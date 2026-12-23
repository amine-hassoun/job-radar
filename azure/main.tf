terraform {
  required_version = ">= 1.6"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" }
    random  = { source = "hashicorp/random", version = "~> 3.0" }
  }
}

provider "azurerm" {
  features {}
}

variable "location" {
  type    = string
  default = "eastus"
}

resource "random_string" "id" { # storage and app names must be unique worldwide
  length  = 8
  special = false
  upper   = false
}

resource "azurerm_resource_group" "rg" {
  name     = "job-radar"
  location = var.location
}

# One storage account: holds the code and the jobs table. The only part that is billed (cents).
resource "azurerm_storage_account" "store" {
  #checkov:skip=CKV_AZURE_206:personal job list that can be re-captured, extras would add cost
  #checkov:skip=CKV_AZURE_33:personal job list that can be re-captured, extras would add cost
  #checkov:skip=CKV2_AZURE_38:personal job list that can be re-captured, extras would add cost
  #checkov:skip=CKV2_AZURE_1:personal job list that can be re-captured, extras would add cost
  #checkov:skip=CKV_AZURE_59:reached with a key from Cloud Shell and the function app, a private network costs money
  #checkov:skip=CKV2_AZURE_33:reached with a key from Cloud Shell and the function app, a private network costs money
  #checkov:skip=CKV2_AZURE_40:reached with a key from Cloud Shell and the function app, a private network costs money
  #checkov:skip=CKV2_AZURE_41:reached with a key from Cloud Shell and the function app, a private network costs money
  name                            = "jobradar${random_string.id.result}"
  resource_group_name             = azurerm_resource_group.rg.name
  location                        = azurerm_resource_group.rg.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_container" "code" {
  #checkov:skip=CKV2_AZURE_21:holds only the code, access logs cost money
  name               = "code"
  storage_account_id = azurerm_storage_account.store.id
}

resource "azurerm_storage_table" "jobs" {
  #checkov:skip=CKV2_AZURE_20:access logs cost money
  name                 = "jobs"
  storage_account_name = azurerm_storage_account.store.name
}

resource "azurerm_service_plan" "plan" {
  #checkov:skip=CKV_AZURE_225:pay-per-use personal app, redundancy is not needed
  #checkov:skip=CKV_AZURE_212:pay-per-use personal app, redundancy is not needed
  name                = "job-radar"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  os_type             = "Linux"
  sku_name            = "FC1" # Flex Consumption: pay per use, with a monthly free grant
}

resource "azurerm_function_app_flex_consumption" "app" {
  name                = "job-radar-${random_string.id.result}"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  service_plan_id     = azurerm_service_plan.plan.id
  https_only          = true

  storage_container_type      = "blobContainer"
  storage_container_endpoint  = "${azurerm_storage_account.store.primary_blob_endpoint}${azurerm_storage_container.code.name}"
  storage_authentication_type = "StorageAccountConnectionString"
  storage_access_key          = azurerm_storage_account.store.primary_access_key

  runtime_name           = "python"
  runtime_version        = "3.13"
  instance_memory_in_mb  = 512
  maximum_instance_count = 40 # the lowest cap the provider accepts

  site_config {}

  app_settings = {
    AzureWebJobsStorage = azurerm_storage_account.store.primary_connection_string
  }

  lifecycle {
    ignore_changes = [app_settings] # deploy.sh adds the secrets, so they never reach Terraform state
  }
}

output "app_name" {
  value = azurerm_function_app_flex_consumption.app.name
}

output "ingest_url" {
  value = "https://${azurerm_function_app_flex_consumption.app.default_hostname}/api/ingest"
}
