"""Daily digest: query the sparse index for unsent captures, email via SNS, then mark them sent."""
import json
import os
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Key

import store

SNS = boto3.client("sns")
TOPIC_ARN = os.environ["TOPIC_ARN"]
INDEX_NAME = os.environ.get("INDEX_NAME", "pending-index")
MAX_ITEMS = 25  # per email; the rest follow the next day


def format_digest(items):
    lines = [f"{len(items)} new captured job(s), newest first.", ""]
    for it in items:
        where = f" ({it['location']})" if it.get("location") else ""
        lines.append(f"{it['title']} — {it['company']}{where}")
        lines.append(f"      {it['url']}")
        lines.append("")
    return "\n".join(lines)


def handler(event, context):
    resp = store.TABLE.query(
        IndexName=INDEX_NAME,
        KeyConditionExpression=Key("digest_pk").eq(store.PENDING),
        ScanIndexForward=False,  # newest first
        Limit=MAX_ITEMS,
    )
    items = resp["Items"]
    if not items:
        print(json.dumps({"sent": 0}))
        return {"sent": 0}

    SNS.publish(
        TopicArn=TOPIC_ARN,
        Subject=f"Job Radar: {len(items)} new job(s)",
        Message=format_digest(items),
    )
    # Publish first, mark second: a failure here can repeat a job tomorrow but never lose one.
    now = datetime.now(timezone.utc).isoformat()
    for it in items:
        store.TABLE.update_item(
            Key={"job_id": it["job_id"]},
            UpdateExpression="REMOVE digest_pk SET notified_at = :t",
            ExpressionAttributeValues={":t": now},
        )
    print(json.dumps({"sent": len(items)}))
    return {"sent": len(items)}
