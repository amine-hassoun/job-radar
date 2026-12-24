# job-radar on Azure

Everything runs in your browser; you install nothing but the extension.

**Cost:** the functions fit the monthly free grant. The storage account is billed, typically cents a month. A budget alert only warns you: it does not stop spending.

1. Create an Azure account with a pay-as-you-go subscription at [portal.azure.com](https://portal.azure.com), and add a budget alert.
2. Open [Azure Cloud Shell](https://shell.azure.com) and choose **Bash**.
3. Paste this, and answer `yes` when Terraform asks:

   ```bash
   git clone https://github.com/amine-hassoun/job-radar && cd job-radar && ./azure/deploy.sh
   ```

4. Install the extension: [download job-radar](https://github.com/amine-hassoun/job-radar/archive/refs/heads/main.zip), unzip it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.
5. Open the extension, click **⚙**, paste the URL and key that the script printed under **My cloud**, and click **Test and connect**.

To remove everything: delete the `job-radar` resource group.
