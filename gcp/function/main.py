"""job-radar on Google Cloud: the same API and daily digest as the AWS version, backed by Firestore."""
import hmac
import json
import os
import re
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import scoring  # copied into the zip from infra/lambda/src, so both clouds score the same way

JOB_ID_RE = re.compile(r"^\d{5,20}$")
KEEP = timedelta(days=30)
_db = None


def jobs():
    global _db
    if _db is None:
        from google.cloud import firestore  # imported late so tests run without the library
        _db = firestore.Client()
    return _db.collection("jobs")


def reply(status, body):
    return json.dumps(body), status, {"Content-Type": "application/json"}


def view(snapshot, full=False):
    job = snapshot.to_dict()
    out = {k: job.get(k) for k in ("title", "company", "location", "url", "score", "matched", "flags")}
    out["jobId"] = snapshot.id
    if full:
        out["description"] = job.get("description", "")
    return out


def add(job):
    """Store one capture. Returns (outcome, score)."""
    if not isinstance(job, dict):
        return "rejected", None
    job_id = str(job.get("jobId", "")).strip()
    title = str(job.get("title", "")).strip()[:300]
    company = str(job.get("company", "")).strip()[:200]
    location = str(job.get("location") or "").strip()[:200]
    description = str(job.get("description", "")).strip()[:12000]
    if not JOB_ID_RE.match(job_id) or not title or not company or len(description) < 100:
        return "rejected", None
    doc = jobs().document(job_id)
    if doc.get().exists:
        return "duplicate", None
    result = scoring.score_job(title, description, location, scoring.similarities([description])[0])
    now = datetime.now(timezone.utc)
    doc.set({
        "title": title, "company": company, "location": location, "description": description,
        "url": f"https://www.linkedin.com/jobs/view/{job_id}/",
        "score": result["score"], "matched": result["matched"], "flags": result["flags"],
        "expires_at": now + KEEP,  # Firestore TTL deletes it after this
        "pending": result["score"] >= scoring.PROFILE["digest_min_score"],  # waiting for the email
    })
    return "stored", result["score"]


def ingest(request):
    """Public HTTPS endpoint the extension calls. The shared key is the only way in."""
    sent = request.headers.get("x-job-radar-key", "")
    if not hmac.compare_digest(sent.encode(), os.environ["JOB_RADAR_KEY"].encode()):
        return reply(401, {"error": "unauthorized"})
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return reply(400, {"error": "expected a JSON object"})
    action = body.get("action")

    if action is None:
        batch = body.get("jobs")
        if not isinstance(batch, list) or not 1 <= len(batch) <= 100:
            return reply(400, {"error": "expected 1-100 jobs"})
        results = [add(job) for job in batch]
        return reply(200, {
            "stored": sum(o == "stored" for o, _ in results),
            "duplicates": sum(o == "duplicate" for o, _ in results),
            "rejected": [i for i, (o, _) in enumerate(results) if o == "rejected"],
            "scores": [s for _, s in results if s is not None],
        })

    if action == "list":
        found = list(jobs().order_by("score", direction="DESCENDING").limit(201).stream())
        return reply(200, {"jobs": [view(s) for s in found[:200]], "more": len(found) > 200})

    ids = body.get("job_ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 100 or not all(JOB_ID_RE.match(str(i)) for i in ids):
        return reply(400, {"error": "expected 1-100 numeric job_ids"})
    if action == "export":
        found = [jobs().document(str(i)).get() for i in ids]
        return reply(200, {"jobs": [view(s, full=True) for s in found if s.exists]})
    if action == "delete":
        for i in ids:
            jobs().document(str(i)).delete()
        return reply(200, {"deleted": len(ids)})
    return reply(400, {"error": "unknown action"})


def send_email(subject, text):
    message = EmailMessage()
    message["From"] = message["To"] = os.environ["EMAIL"]  # you email yourself
    message["Subject"] = subject
    message.set_content(text)
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as server:
        server.login(os.environ["EMAIL"], os.environ["SMTP_PASSWORD"])
        server.send_message(message)


def digest(request):
    """Called once a day by Cloud Scheduler: email new matches, then mark them sent."""
    found = sorted(jobs().where("pending", "==", True).stream(), key=lambda s: -s.to_dict()["score"])
    found = found[: scoring.PROFILE["max_digest_items"]]
    if not found:
        return reply(200, {"sent": 0})
    lines = [f"{j['score']:>3} · {j['title']} — {j['company']}\n      {j['url']}" for j in (s.to_dict() for s in found)]
    send_email(f"Job Radar: {len(found)} new match(es)", "\n\n".join(lines))
    for s in found:  # send first, mark second: a failure can repeat a job but never lose one
        jobs().document(s.id).update({"pending": False})
    return reply(200, {"sent": len(found)})
