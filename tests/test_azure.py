"""The shared handler running on the Azure Table adapter, with an in-memory table client."""
import importlib.util
import json
import pathlib
import sys
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "infra/lambda/src"))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


core = load("az_core", "gcp/function/main.py")
tables = load("az_tables", "azure/function/tables.py")


class Client(dict):
    def query_entities(self, _, parameters):
        return [self[parameters["id"]]] if parameters["id"] in self else []

    def upsert_entity(self, entity):
        self.setdefault(entity["RowKey"], {}).update(entity)

    def delete_entity(self, _, key):
        self.pop(key, None)

    def list_entities(self):
        return list(self.values())


def call(body):
    request = SimpleNamespace(headers={"x-job-radar-key": "k"}, get_json=lambda silent: body)
    return json.loads(core.ingest(request)[0])


def test_api_on_table_storage(monkeypatch):
    client = Client()
    table = tables.Table(client)
    monkeypatch.setattr(core, "jobs", lambda: table)
    monkeypatch.setattr(core, "send_email", lambda *a: None)
    monkeypatch.setenv("JOB_RADAR_KEY", "k")
    job = {"jobId": "1111111111", "title": "DevOps Engineer", "company": "Co",
           "description": "Terraform, Kubernetes and AWS with CI/CD pipelines, remote. " * 3}

    assert call({"jobs": [job]})["stored"] == 1 and call({"jobs": [job]})["duplicates"] == 1
    assert call({"action": "list"})["jobs"][0]["title"] == "DevOps Engineer"
    assert json.loads(core.digest(None)[0]) == {"sent": 1}
    assert json.loads(core.digest(None)[0]) == {"sent": 0}
    table.purge(datetime.now(timezone.utc) + timedelta(days=31))
    assert not client
