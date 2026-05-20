function getAskConversationExternalKey(req) {
  const explicitKey = req.get('X-YeneDesk-Device-Id') || req.get('X-Device-Id') || req.get('X-Session-Id');
  let baseKey;
  if (explicitKey && explicitKey.trim()) {
    baseKey = `device:${explicitKey.trim()}`;
  } else if (req.auth?.type === 'session' && req.auth.csrf) {
    baseKey = `session:${req.auth.csrf}`;
  } else {
    baseKey = `${req.auth?.type || 'web'}:default`;
  }

  const convId = req.get('X-YeneDesk-Conversation-Id');
  if (convId && convId.trim()) {
    return `${baseKey}-${convId.trim()}`;
  }
  return baseKey;
}

function getBaseExternalKey(req) {
  const explicitKey = req.get('X-YeneDesk-Device-Id') || req.get('X-Device-Id') || req.get('X-Session-Id');
  if (explicitKey && explicitKey.trim()) {
    return `device:${explicitKey.trim()}`;
  }
  if (req.auth?.type === 'session' && req.auth.csrf) {
    return `session:${req.auth.csrf}`;
  }
  return `${req.auth?.type || 'web'}:default`;
}

module.exports = {
  getAskConversationExternalKey,
  getBaseExternalKey,
};
