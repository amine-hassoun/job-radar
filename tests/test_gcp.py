"""The Google Cloud handler against an in-memory stand-in for Firestore."""
import importlib.util
import json
import pathlib
import sys
from types import SimpleNamespace

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "infra/lambda/src"))
spec = importlib.util.spec_from_file_location("gcp_main", ROOT / "gcp/function/main.py")
gcp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gcp)


class Doc:
    def __init__(self, store, key):
        self.store, self.id = store, key

    exists = property(lambda self: self.id in self.store)

    def get(self):
        return self

    def to_dict(self):
        return self.store[self.id]

    def set(self, value):
        self.store[self.id] = value

    def update(self, value):
        self.store[self.id].update(value)

    def delete(self):
        self.store.pop(self.id, None)


class Jobs(dict):
    def document(self, key):
        return Doc(self, key)

    def order_by(self, *_, **__):
        docs = sorted((Doc(self, k) for k in self), key=lambda d: d.to_dict()["expires_at"], reverse=True)
        return SimpleNamespace(limit=lambda n: SimpleNamespace(stream=lambda: docs[:n]))

    def where(self, field, _, value):
        return SimpleNamespace(stream=lambda: [Doc(self, k) for k, v in self.items() if v[field] == value])


def call(body, key="k"):
    request = SimpleNamespace(headers={"x-job-radar-key": key}, get_json=lambda silent: body)
    text, status, _ = gcp.ingest(request)
    return status, json.loads(text)


def test_api_and_digest(monkeypatch):
    store, sent = Jobs(), []
    monkeypatch.setattr(gcp, "jobs", lambda: store)
    monkeypatch.setattr(gcp, "send_email", lambda *a: sent.append(a))
    monkeypatch.setenv("JOB_RADAR_KEY", "k")
    job = {"jobId": "1111111111", "title": "DevOps Engineer", "company": "Co",
           "description": "Terraform, Kubernetes and AWS with CI/CD pipelines, remote. " * 3}

    assert call({"action": "list"}, key="wrong")[0] == 401
    assert call({"jobs": [job, {}]})[1]["rejected"] == [1]
    assert call({"jobs": [job]})[1]["duplicates"] == 1
    assert call({"action": "list"})[1]["jobs"][0]["jobId"] == "1111111111"
    assert "Terraform" in call({"action": "export", "job_ids": ["1111111111"]})[1]["jobs"][0]["description"]
    assert json.loads(gcp.digest(None)[0]) == {"sent": 1} and len(sent) == 1
    assert json.loads(gcp.digest(None)[0]) == {"sent": 0}
    assert call({"action": "delete", "job_ids": ["1111111111"]})[1]["deleted"] == 1 and not store
