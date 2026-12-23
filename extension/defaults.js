// Starting preferences, editable in the popup's settings. Shared by the popup and the service worker.
const DEFAULT_PREFS = {
  titles: [
    'DevOps Engineer', 'DevOps Consultant', 'Cloud Engineer', 'Cloud Infrastructure Engineer',
    'Platform Engineer', 'Site Reliability Engineer (SRE)', 'DevSecOps Engineer',
    'CloudOps Engineer', 'Infrastructure Engineer', 'Automation Engineer',
  ],
  workplace: ['Remote'],
  levels: [],
  location: '',
  extra: '',
  hours: 30,
  skills: [
    'Terraform', 'Kubernetes', 'AWS', 'Azure', 'Docker', 'CI/CD', 'GitHub Actions', 'Ansible',
    'Prometheus', 'Grafana', 'Linux', 'Python', 'Bash',
  ],
};
