"""job-radar on Google Cloud: the same API and daily digest as the AWS version, backed by Firestore."""
import hmac
import json
import os
import re
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage


JOB_ID_RE = re.compile(r"^\d{5,20}$")
KEEP = timedelta(days=30)
MAX_ITEMS = 25  # jobs per daily email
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
    out = {k: job.get(k) for k in ("title", "company", "location", "url")}
    out["jobId"] = snapshot.id
    if full:
        out["description"] = job.get("description", "")
    return out


def add(job):
    """Store one capture. Returns the outcome."""
    if not isinstance(job, dict):
        return "rejected"
    job_id = str(job.get("jobId", "")).strip()
    title = str(job.get("title", "")).strip()[:300]
    company = str(job.get("company", "")).strip()[:200]
    location = str(job.get("location") or "").strip()[:200]
    description = str(job.get("description", "")).strip()[:12000]
    if not JOB_ID_RE.match(job_id) or not title or not company or len(description) < 100:
        return "rejected"
    doc = jobs().document(job_id)
    if doc.get().exists:
        return "duplicate"
    now = datetime.now(timezone.utc)
    doc.set({
        "title": title, "company": company, "location": location, "description": description,
        "url": f"https://www.linkedin.com/jobs/view/{job_id}/",
        "expires_at": now + KEEP,  # Firestore TTL deletes it after this
        "pending": True,  # waiting for the email
    })
    return "stored"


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
            "stored": sum(o == "stored" for o in results),
            "duplicates": sum(o == "duplicate" for o in results),
            "rejected": [i for i, o in enumerate(results) if o == "rejected"],
        })

    if action == "list":
        found = list(jobs().order_by("expires_at", direction="DESCENDING").limit(201).stream())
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
    """Called once a day by Cloud Scheduler: email new captures, then mark them sent."""
    found = sorted(jobs().where("pending", "==", True).stream(), key=lambda s: s.to_dict()["expires_at"], reverse=True)
    found = found[: MAX_ITEMS]
    if not found:
        return reply(200, {"sent": 0})
    lines = [f"{j['title']} — {j['company']}\n      {j['url']}" for j in (s.to_dict() for s in found)]
    send_email(f"Job Radar: {len(found)} new job(s)", "\n\n".join(lines))
    for s in found:  # send first, mark second: a failure can repeat a job but never lose one
        jobs().document(s.id).update({"pending": False})
    return reply(200, {"sent": len(found)})
