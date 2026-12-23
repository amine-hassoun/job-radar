# job-radar

Save the LinkedIn jobs you look at, see the best matches first, and copy them all in one click to write your applications.

Pick **one** of the two options.

## ⭐ Option 1: on your computer (recommended: easiest, free, no account)

You need Google Chrome or Microsoft Edge.

1. **[Download job-radar](https://github.com/amine-hassoun/job-radar/archive/refs/heads/main.zip)**.
2. Unzip it (on Windows: right-click the file, then **Extract All**). Keep the folder; the browser uses it.
3. Type `chrome://extensions` (or `edge://extensions`) in the address bar and press Enter.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and choose the `extension` folder inside `job-radar-main`.

Done. Your jobs are saved in your browser only. Removing the extension deletes them, and each job is removed after 30 days.

## Use it

1. Click the job-radar icon (under the puzzle-piece button), then **⚙**. Enter your job titles and skills.
2. Click **Search LinkedIn jobs**.
3. On a job you like, click **Capture**. Or tick **Record mode** to save every job you open.
4. Click **Copy job list** and paste it where you write your cover letters.
5. After applying, tick the job and click **Delete checked (applied)**.

## Option 2: in your own cloud (for technical users)

Adds a daily email with your best new matches.

| Cloud | Status |
|---|---|
| ⭐ **AWS (recommended)** | [setup guide](docs/aws.md) (one script, needs the AWS CLI and Terraform) |
| Google Cloud | [setup guide](docs/gcp.md) (runs in your browser's Cloud Shell) |
| Azure | Coming next |

## How it is built

Chrome extension (Manifest V3). The AWS version uses Lambda, DynamoDB, EventBridge and SNS, managed with Terraform and tested in CI. Details: [docs/aws.md](docs/aws.md). License: [MIT](LICENSE).
