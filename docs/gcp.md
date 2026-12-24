# job-radar on Google Cloud

Everything runs in your browser; you install nothing but the extension.

1. Create a project with billing at [console.cloud.google.com](https://console.cloud.google.com), and add a budget alert. Normal personal use fits the free allowances, but an alert only warns you: it does not stop spending.
2. Open [Cloud Shell](https://shell.cloud.google.com) and select your project: `gcloud config set project YOUR_PROJECT_ID`
3. Paste this, and answer `yes` when Terraform asks:

   ```bash
   git clone https://github.com/amine-hassoun/job-radar && cd job-radar && ./gcp/deploy.sh
   ```

4. Install the extension: [download job-radar](https://github.com/amine-hassoun/job-radar/archive/refs/heads/main.zip), unzip it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.
5. Open the extension, click **⚙**, paste the URL and key that the script printed under **My cloud**, and click **Test and connect**.

To remove everything: `terraform -chdir=gcp destroy`, or delete the project.
