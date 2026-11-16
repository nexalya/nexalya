// Función programada de Netlify: cada 5 minutos llama a la ruta que
// publica lo programado en el Planificador (app/api/cron/publish/route.ts).
// Igual que instagram-sync.mts: necesita CRON_SECRET en Netlify.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("publish-scheduled: faltan URL o CRON_SECRET");
    return;
  }
  const res = await fetch(`${base}/api/cron/publish`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  console.log("publish-scheduled", res.status, (await res.text()).slice(0, 2000));
};

export const config = {
  schedule: "*/5 * * * *",
};
