import json

from conftest import LONG_DESC


def event(jobs, key="s3cret"):
    return {"headers": {"x-job-radar-key": key}, "body": json.dumps({"jobs": jobs})}


def job(job_id="1234567890", title="DevOps Engineer", desc=LONG_DESC):
    return {"jobId": job_id, "title": title, "company": "Acme", "location": "Paris, France", "description": desc}


# ---- scoring ----
def test_good_job_scores_high(aws):
    sim = aws.scoring.similarities([LONG_DESC])[0]
    r = aws.scoring.score_job("Platform Engineer", LONG_DESC, "Remote, Europe", sim)
    assert r["score"] >= 70 and "terraform" in r["matched"] and not r["flags"]


def test_irrelevant_job_scores_low(aws):
    desc = "Senior Java backend developer building Spring microservices for banking. Oracle, Maven, Jenkins."
    sim = aws.scoring.similarities([desc])[0]
    assert aws.scoring.score_job("Java Developer", desc, "Paris", sim)["score"] < 30


def test_us_only_is_flagged_and_below_threshold(aws):
    desc = LONG_DESC + " Must be located in the United States. US work authorization required."
    sim = aws.scoring.similarities([desc])[0]
    r = aws.scoring.score_job("DevOps Engineer", desc, "Remote", sim)
    assert "check-eligibility" in r["flags"]


def test_excluded_title(aws):
    sim = aws.scoring.similarities([LONG_DESC])[0]
    r = aws.scoring.score_job("DevOps Intern", LONG_DESC, "Paris", sim)
    assert "title-excluded" in r["flags"] and r["score"] < 60


def test_similarity_in_range(aws):
    sims = aws.scoring.similarities([LONG_DESC, "cooking pasta with tomatoes", ""])
    assert all(0 <= s <= 1 for s in sims) and sims[0] > sims[1]


# ---- ingest ----
def test_ingest_unauthorized(aws):
    assert aws.ingest.handler(event([job()], key="wrong"), None)["statusCode"] == 401


def test_ingest_store_then_duplicate(aws):
    first = json.loads(aws.ingest.handler(event([job()]), None)["body"])
    assert first["stored"] == 1 and first["scores"][0] >= 45
    second = json.loads(aws.ingest.handler(event([job()]), None)["body"])
    assert second["duplicates"] == 1 and second["stored"] == 0


def test_ingest_rejects_short_description(aws):
    body = json.loads(aws.ingest.handler(event([job(desc="too short")]), None)["body"])
    assert body["rejected"] == [0]


# ---- digest ----
def test_digest_sends_once_and_clears(aws):
    aws.ingest.handler(event([job("1111111111"), job("2222222222", title="SRE")]), None)
    assert aws.digest.handler({}, None)["sent"] == 2
    assert aws.digest.handler({}, None)["sent"] == 0  # marked as notified, sparse index emptied


# ---- extension API: list / export / delete ----
def call(aws, body):
    out = aws.ingest.handler({"headers": {"x-job-radar-key": "s3cret"}, "body": json.dumps(body)}, None)
    return out["statusCode"], json.loads(out["body"])


def test_list_returns_every_job_best_first(aws):
    aws.ingest.handler(event([job("2222222222", title="Java Developer",
                                  desc="Spring microservices for banking, Oracle and Maven. " * 4),
                              job("1111111111", title="DevOps Engineer")]), None)
    status, body = call(aws, {"action": "list"})
    assert status == 200 and [j["jobId"] for j in body["jobs"]] == ["1111111111", "2222222222"]


def test_export_returns_full_description(aws):
    aws.ingest.handler(event([job("1111111111")]), None)
    status, body = call(aws, {"action": "export", "job_ids": ["1111111111", "5555555555"]})
    assert status == 200 and len(body["jobs"]) == 1
    assert body["jobs"][0]["description"].startswith("We are hiring") and body["jobs"][0]["score"] >= 45


def test_delete_removes_from_list_and_table(aws):
    aws.ingest.handler(event([job("1111111111"), job("2222222222")]), None)
    assert call(aws, {"action": "delete", "job_ids": ["1111111111"]}) == (200, {"deleted": 1})
    assert [j["jobId"] for j in call(aws, {"action": "list"})[1]["jobs"]] == ["2222222222"]
    assert call(aws, {"action": "export", "job_ids": ["1111111111"]})[1]["jobs"] == []


def test_api_validation(aws):
    assert call(aws, {"action": "nope"})[0] == 400
    assert call(aws, {"action": "delete", "job_ids": []})[0] == 400
    assert call(aws, {"action": "delete", "job_ids": ["abc"]})[0] == 400
    assert call(aws, {"action": "export"})[0] == 400
    assert aws.ingest.handler({"headers": {"x-job-radar-key": "bad"}, "body": json.dumps({"action": "list"})}, None)["statusCode"] == 401


# ---- list cut-off and the 100-id limit ----
def test_list_reports_when_more_jobs_exist_than_one_page(aws):
    for i in range(205):
        item = aws.store.build_item(source="linkedin-extension", ext_id=str(5000000000 + i), title="SRE", company="Co",
                                    location="x", description=LONG_DESC, url=f"https://x/{i}", similarity=0.2)
        aws.store.put_new(item)
    body = call(aws, {"action": "list"})[1]
    assert len(body["jobs"]) == 200 and body["more"] is True


def test_list_says_no_more_when_everything_fits(aws):
    aws.ingest.handler(event([job("1111111111")]), None)
    assert call(aws, {"action": "list"})[1]["more"] is False


def test_delete_accepts_100_ids_and_rejects_101(aws):
    ids = [str(6000000000 + i) for i in range(101)]
    assert call(aws, {"action": "delete", "job_ids": ids[:100]}) == (200, {"deleted": 100})
    assert call(aws, {"action": "delete", "job_ids": ids})[0] == 400   # the error the popup used to hit with "select all"
