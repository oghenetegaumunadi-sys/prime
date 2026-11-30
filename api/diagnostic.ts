export default function handler(req: any, res: any) {
  return res.status(200).json({
    ok: true,
    service: "prime-diagnostic",
    runtime: "vercel-node"
  });
}
