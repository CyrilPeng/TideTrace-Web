export function xml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

export function xmlResponse(body: string) {
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' + body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  })
}
