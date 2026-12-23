terraform {
  required_version = ">= 1.6"
  required_providers {
    google  = { source = "hashicorp/google", version = "~> 7.0" }
    archive = { source = "hashicorp/archive", version = "~> 2.0" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
  }
}

variable "project_id" { type = string }
variable "email" { type = string }
variable "region" {
  type    = string
  default = "us-central1"
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# ---- database: jobs expire by themselves ----
resource "google_firestore_database" "db" {
  name            = "(default)"
  location_id     = var.region
  type            = "FIRESTORE_NATIVE"
  deletion_policy = "DELETE"
}

resource "google_firestore_field" "ttl" {
  database   = google_firestore_database.db.name
  collection = "jobs"
  field      = "expires_at"
  ttl_config {}
}

# ---- code: one zip for both functions, scoring shared with AWS ----
data "archive_file" "app" {
  type        = "zip"
  output_path = "${path.module}/build/app.zip"
  dynamic "source" {
    for_each = {
      "main.py"          = "${path.module}/function/main.py"
      "requirements.txt" = "${path.module}/function/requirements.txt"
      "scoring.py"       = "${path.module}/../infra/lambda/src/scoring.py"
      "profile.json"     = "${path.module}/../infra/lambda/src/profile.json"
    }
    content {
      filename = source.key
      content  = file(source.value)
    }
  }
}

resource "google_storage_bucket" "src" {
  #checkov:skip=CKV_GCP_78:holds only the code zip, rebuilt on every deploy
  #checkov:skip=CKV_GCP_62:private bucket with no user data, access logs would need a second bucket
  name                        = "${var.project_id}-job-radar-src"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true
}

resource "google_storage_bucket_object" "app" {
  name   = "app-${data.archive_file.app.output_md5}.zip"
  bucket = google_storage_bucket.src.name
  source = data.archive_file.app.output_path
}

# Container images are cleaned up so storage stays inside the free 0.5 GB.
resource "google_artifact_registry_repository" "images" {
  #checkov:skip=CKV_GCP_84:customer-managed keys cost money, Google-managed encryption is on
  repository_id = "job-radar"
  location      = var.region
  format        = "DOCKER"
  cleanup_policies {
    id     = "keep-latest"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }
  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"
    condition {
      older_than = "86400s"
    }
  }
}

# ---- identities: one per job, least privilege ----
resource "google_service_account" "sa" {
  for_each   = toset(["run", "build", "scheduler"])
  account_id = "job-radar-${each.key}"
}

resource "google_project_iam_member" "build" {
  #checkov:skip=CKV_GCP_49:Google's standard role for the build account
  project = var.project_id
  role    = "roles/cloudbuild.builds.builder"
  member  = "serviceAccount:${google_service_account.sa["build"].email}"
}

resource "google_project_iam_member" "database" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.sa["run"].email}"
}

resource "google_secret_manager_secret_iam_member" "read" {
  for_each  = toset(["job-radar-key", "job-radar-smtp"])
  secret_id = each.key # created by deploy.sh, so the values never reach Terraform state
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.sa["run"].email}"
}

# New permissions take a moment to apply; without this wait the first build can fail.
resource "time_sleep" "iam" {
  create_duration = "90s"
  depends_on = [
    google_project_iam_member.build,
    google_project_iam_member.database,
    google_secret_manager_secret_iam_member.read,
  ]
}

# ---- functions ----
locals {
  functions = {
    ingest = { JOB_RADAR_KEY = "job-radar-key" }
    digest = { SMTP_PASSWORD = "job-radar-smtp" }
  }
}

resource "google_cloudfunctions2_function" "app" {
  #checkov:skip=CKV_GCP_124:ingest is called from the browser, digest requires the scheduler identity
  for_each = local.functions
  name     = "job-radar-${each.key}"
  location = var.region

  build_config {
    runtime           = "python313"
    entry_point       = each.key
    service_account   = google_service_account.sa["build"].id
    docker_repository = google_artifact_registry_repository.images.id
    source {
      storage_source {
        bucket = google_storage_bucket.src.name
        object = google_storage_bucket_object.app.name
      }
    }
  }

  service_config {
    service_account_email = google_service_account.sa["run"].email
    available_memory      = "256M"
    timeout_seconds       = 60
    max_instance_count    = 1 # caps what a flood of requests could cost
    environment_variables = { EMAIL = var.email }
    dynamic "secret_environment_variables" {
      for_each = each.value
      content {
        key        = secret_environment_variables.key
        secret     = secret_environment_variables.value
        project_id = var.project_id
        version    = "latest"
      }
    }
  }

  depends_on = [time_sleep.iam, google_firestore_database.db]
}

# The extension reaches ingest from the internet (guarded by the key). Only the scheduler reaches digest.
resource "google_cloud_run_service_iam_member" "invoke" {
  #checkov:skip=CKV_GCP_102:ingest is public on purpose and checks a secret key
  for_each = {
    ingest = "allUsers"
    digest = "serviceAccount:${google_service_account.sa["scheduler"].email}"
  }
  location = var.region
  service  = google_cloudfunctions2_function.app[each.key].name
  role     = "roles/run.invoker"
  member   = each.value
}

resource "google_cloud_scheduler_job" "digest" {
  name      = "job-radar-digest-daily"
  schedule  = "30 5 * * *"
  time_zone = "Etc/UTC"
  http_target {
    http_method = "POST"
    uri         = google_cloudfunctions2_function.app["digest"].service_config[0].uri
    oidc_token {
      service_account_email = google_service_account.sa["scheduler"].email
    }
  }
}

output "ingest_url" {
  value = google_cloudfunctions2_function.app["ingest"].service_config[0].uri
}
