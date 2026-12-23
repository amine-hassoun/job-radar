# job-radar on Google Cloud

Everything runs in your browser; you install nothing but the extension.

1. Create a project with billing at [console.cloud.google.com](https://console.cloud.google.com), and add a budget alert. Normal personal use fits the free allowances, but an alert only warns you: it does not stop spending.
2. Turn on 2-Step Verification on your Google account, then create an [app password](https://myaccount.google.com/apppasswords) for the daily email.
3. Open [Cloud Shell](https://shell.cloud.google.com) and select your project: `gcloud config set project YOUR_PROJECT_ID`
4. Paste this, with your Gmail address, and answer `yes` when Terraform asks:

   ```bash
   git clone https://github.com/amine-hassoun/job-radar && cd job-radar && ./gcp/deploy.sh you@gmail.com
   ```

5. Unzip the downloaded file, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.

To remove everything: `terraform -chdir=gcp destroy`, or delete the project.
