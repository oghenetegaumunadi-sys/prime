export default async function handler(req: any, res: any) {
  try {
    const serverModule = await import('../server');

    return res.status(200).json({
      ok: true,
      serverImported: true,
      hasDefaultExport: Boolean(serverModule.default)
    });
  } catch (error: any) {
    return res.status(500).json({
      ok: false,
      serverImported: false,
      error: error?.message || String(error),
      stack: error?.stack || null
    });
  }
}
