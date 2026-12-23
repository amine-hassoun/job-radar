"""Makes Azure Table storage look like the small part of Firestore that core.py uses."""
import json
from types import SimpleNamespace


def encode(job):  # a table cell cannot hold a list
    return {k: json.dumps(v) if isinstance(v, list) else v for k, v in job.items()}


def decode(entity):
    job = dict(entity)
    for key in ("matched", "flags"):
        job[key] = json.loads(job.get(key, "[]"))
    return job


class Snapshot:
    def __init__(self, key, data):
        self.id, self.data, self.exists = key, data, data is not None

    def to_dict(self):
        return self.data


class Document:
    def __init__(self, client, key):
        self.client, self.id = client, key

    def get(self):
        found = list(self.client.query_entities(
            "PartitionKey eq 'job' and RowKey eq @id", parameters={"id": self.id}))
        return Snapshot(self.id, decode(found[0]) if found else None)

    def set(self, job):
        self.client.upsert_entity({"PartitionKey": "job", "RowKey": self.id, **encode(job)})

    update = set  # upsert merges, so a partial update keeps the other cells

    def delete(self):
        self.client.delete_entity("job", self.id)


class Table:
    def __init__(self, client):
        self.client = client

    def document(self, key):
        return Document(self.client, key)

    def all(self):
        return [Snapshot(e["RowKey"], decode(e)) for e in self.client.list_entities()]

    def order_by(self, field, direction=None):
        ranked = sorted(self.all(), key=lambda s: -s.data[field])  # one user: sorting here is enough
        return SimpleNamespace(limit=lambda n: SimpleNamespace(stream=lambda: ranked[:n]))

    def where(self, field, _, value):
        return SimpleNamespace(stream=lambda: [s for s in self.all() if s.data.get(field) == value])

    def purge(self, now):
        for snapshot in self.all():
            if snapshot.data["expires_at"] < now:
                self.document(snapshot.id).delete()
