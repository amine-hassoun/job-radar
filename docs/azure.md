# job-radar on Azure

Everything runs in your browser; you install nothing but the extension.

**Cost:** the functions fit the monthly free grant. The storage account is billed, typically cents a month. A budget alert only warns you: it does not stop spending.

1. Create an Azure account with a pay-as-you-go subscription at [portal.azure.com](https://portal.azure.com), and add a budget alert.
2. Turn on 2-Step Verification on your Google account, then create an [app password](https://myaccount.google.com/apppasswords) for the daily email.
3. Open [Azure Cloud Shell](https://shell.azure.com) and choose **Bash**.
4. Paste this, with your Gmail address, and answer `yes` when Terraform asks:

   ```bash
   git clone https://github.com/amine-hassoun/job-radar && cd job-radar && ./azure/deploy.sh you@gmail.com
   ```

5. Unzip the downloaded file, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.

To remove everything: delete the `job-radar` resource group.
