// Tesla Fleet public key host for Home Assistant.
// Paste the PUBLIC key Home Assistant generates during Tesla Fleet setup
// between the backticks below. Never put a private key here.
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
PASTE_PUBLIC_KEY_HERE
-----END PUBLIC KEY-----
`;

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/.well-known/appspecific/com.tesla.3p.public-key.pem") {
      return new Response(PUBLIC_KEY, {
        headers: { "content-type": "application/x-pem-file", "cache-control": "public, max-age=3600" },
      });
    }
    return new Response("Not found", { status: 404 });
  },
};
