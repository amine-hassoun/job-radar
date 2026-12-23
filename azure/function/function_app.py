"""job-radar on Azure. The API and digest are the Google Cloud code (core.py); only storage differs."""
import os
from datetime import datetime, timezone

import azure.functions as func
from azure.data.tables import TableClient

import core  # gcp/function/main.py, copied in by deploy.sh
from tables import Table

table = Table(TableClient.from_connection_string(os.environ["AzureWebJobsStorage"], "jobs"))
core.jobs = lambda: table  # swap Firestore for Azure Table storage
app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)  # core checks the secret key itself


class Request:
    def __init__(self, req):
        self.headers, self.req = req.headers, req

    def get_json(self, silent=True):
        try:
            return self.req.get_json()
        except ValueError:
            return None


@app.route(route="ingest", methods=["POST"])
def ingest(req: func.HttpRequest) -> func.HttpResponse:
    body, status, headers = core.ingest(Request(req))
    return func.HttpResponse(body, status_code=status, headers=headers)


@app.timer_trigger(schedule="0 30 5 * * *", arg_name="timer")  # daily, 05:30 UTC
def digest(timer: func.TimerRequest) -> None:
    table.purge(datetime.now(timezone.utc))  # Table storage has no automatic expiry
    core.digest(None)
