export const operations = [
  {
    id: 'health',
    title: 'Backend health',
    command: 'curl --fail --silent --show-error http://127.0.0.1:3010/api/health',
  },
  {
    id: 'ready',
    title: 'Production readiness',
    command: 'curl --fail --silent --show-error http://127.0.0.1:3010/api/ready | jq',
  },
  {
    id: 'service',
    title: 'Backend service status',
    command: 'sudo systemctl status yenedesk-backend --no-pager',
  },
  {
    id: 'logs',
    title: 'Backend logs',
    command: 'sudo journalctl -u yenedesk-backend -n 120 --no-pager',
  },
  {
    id: 'verify',
    title: 'Deployment verify',
    command: 'BOT_HOSTNAME=bot.example.com bash deploy/digitalocean/verify.sh',
  },
  {
    id: 'webhook',
    title: 'Set Telegram webhook',
    command: 'cd backend && npm run telegram:set-webhook',
  },
]

export const serviceDefinitions = [
  { id: 'health', label: 'API health', path: '/api/health', protected: false },
  { id: 'ready', label: 'Readiness checks', path: '/api/ready', protected: false },
  { id: 'integrations', label: 'AI and Telegram', path: '/api/integrations/status', protected: true },
  { id: 'webhook', label: 'Telegram webhook', path: '/api/integrations/telegram/webhook', protected: true },
]
