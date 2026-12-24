# Unencrypted on purpose: CloudWatch alarms cannot publish to a topic encrypted with the AWS-managed
# alias/aws/sns key, and the payload is just public job titles. See .checkov.yaml.
resource "aws_sns_topic" "job_radar" {
  name = "job-radar"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.job_radar.arn
  protocol  = "email"
  endpoint  = var.notification_email # AWS emails a confirmation link: click it once
}

# 1 alarm. Free tier covers 10 alarms per account (project 2 already uses 3).
locals {
  functions = {
    ingest = aws_lambda_function.ingest.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "errors" {
  for_each = local.functions

  alarm_name          = "job-radar-${each.key}-errors"
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = each.value }
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.job_radar.arn]
}

output "sns_topic_arn" {
  value = aws_sns_topic.job_radar.arn
}
