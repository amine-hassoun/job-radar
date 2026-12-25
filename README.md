# job-radar

Save the LinkedIn jobs you look at, keep them in one list, and copy them all in one click to write your applications.

Pick **one** of the two options.

## ⭐ Option 1: on your computer (recommended: easiest, completely free, no account)

You need Google Chrome or Microsoft Edge.

1. **[Download job-radar](https://github.com/amine-hassoun/job-radar/archive/refs/heads/main.zip)**.
2. Unzip it (on Windows: right-click the file, then **Extract All**). Keep the folder; the browser uses it.
3. Type `chrome://extensions` (or `edge://extensions`) in the address bar and press Enter.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and choose the `extension` folder inside `job-radar-main`.

Done. Your jobs are saved in your browser only. Removing the extension deletes them, and each job is removed after 30 days.

## Use it

1. Click the job-radar icon (under the puzzle-piece button), then **⚙**. Enter your job titles.
2. Click **Search LinkedIn jobs**.
3. On a job you like, click **Capture**. Or tick **Record mode** to save every job you open.
4. Click **Copy job list** and paste it where you write your cover letters.
5. After applying, tick the job and click **Delete checked (applied)**.

## ✨ AI powered tab (optional, works with every option)

Bring your own API key (Anthropic, OpenAI, Google Gemini or any OpenAI-compatible service) to rate jobs against your CV, filter them by language, level and work mode, and write a cover letter per job. Your AI provider charges for this use; it is not part of the free options.

In the extension, click **✨ AI powered**. The first time, it opens the AI settings: enter your key, pick a model and add your CV, then click it again to switch AI on.

## Option 2: in your own cloud (for technical users)

Keeps your jobs in your own cloud account instead of one browser. Set it up with your cloud's guide, then paste its URL and key into the extension under **⚙**. The **Set up my cloud** button there copies the command and opens the terminal for you.

| Cloud | Cost | Setup |
|---|---|---|
| ⭐ **AWS (recommended)** | Free* | [guide](docs/aws.md) (runs in your browser) |
| Google Cloud | Free* | [guide](docs/gcp.md) (runs in your browser) |
| Azure | Nearly free: storage is billed, typically cents a month | [guide](docs/azure.md) (runs in your browser) |

\* Free within the provider's free allowances. A cloud account needs a payment card.

## How it is built

Chrome extension (Manifest V3) with serverless Python backends for AWS, Google Cloud and Azure, managed with Terraform and checked in CI. Details: [docs/aws.md](docs/aws.md). License: [MIT](LICENSE).
