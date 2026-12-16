import { getDb } from "../api/queries/connection";
import { incidentEvents, incidents, messages, nodes } from "./schema";

async function seed() {
  const db = getDb();
  const existing = await db.query.nodes.findFirst({
    where: (table, { eq }) => eq(table.nodeKey, "TEST-BASE-01"),
  });
  if (existing) {
    console.log("Los datos de ensayo ya existen; no se duplicaron.");
    process.exit(0);
  }
  const now = new Date();
  await db.insert(nodes).values([
    {
      nodeKey: "TEST-BASE-01",
      name: "Base de ensayo C2",
      kind: "base",
      location: "Laboratorio · datos de ensayo",
      latitude: "-35.6742000",
      longitude: "-71.7488000",
      battery: 100,
      voltageMv: 4200,
      rssi: -68,
      snrTenths: 72,
      hops: 0,
      firmware: "ensayo",
      protocol: "meshcore",
      lastSeen: now,
      isTest: true,
    },
    {
      nodeKey: "TEST-REP-02",
      name: "Repetidor de ensayo",
      kind: "repeater",
      location: "Punto elevado · datos de ensayo",
      latitude: "-35.6691000",
      longitude: "-71.7412000",
      battery: 78,
      voltageMv: 3980,
      rssi: -82,
      snrTenths: 45,
      hops: 1,
      firmware: "ensayo",
      protocol: "meshcore",
      lastSeen: now,
      isTest: true,
    },
    {
      nodeKey: "TEST-PE-03",
      name: "Punto de Encuentro de ensayo",
      kind: "point",
      location: "Sede comunitaria · datos de ensayo",
      latitude: "-35.6803000",
      longitude: "-71.7546000",
      battery: 61,
      voltageMv: 3820,
      rssi: -96,
      snrTenths: 18,
      hops: 2,
      firmware: "ensayo",
      protocol: "meshcore",
      lastSeen: new Date(now.getTime() - 15 * 60000),
      isTest: true,
    },
  ]);
  await db.insert(incidents).values({
    publicId: "ENSAYO-E1-001",
    externalId: "ensayo-e1-001",
    kind: "Escenario controlado E1 · off-grid",
    description:
      "Registro de validación funcional del circuito de alerta. No corresponde a una emergencia real.",
    priority: "high",
    status: "new",
    peopleCount: 0,
    reporterName: "Equipo de validación",
    location: "Laboratorio / territorio de ensayo",
    latitude: "-35.6803000",
    longitude: "-71.7546000",
    isTest: true,
  });
  const createdIncident = await db.query.incidents.findFirst({
    where: (table, { eq }) => eq(table.publicId, "ENSAYO-E1-001"),
  });
  if (!createdIncident)
    throw new Error("No fue posible confirmar el incidente de ensayo.");
  const id = createdIncident.id;
  await db.insert(incidentEvents).values({
    incidentId: id,
    eventType: "test",
    message:
      "Incidente inicial de ensayo creado para verificar persistencia, asignación y trazabilidad.",
  });
  await db.insert(messages).values({
    externalId: "ensayo-msg-001",
    direction: "inbound",
    channel: "ensayo",
    nodeKey: "TEST-PE-03",
    incidentId: id,
    body: "Mensaje de ensayo: verificar recepción, bitácora y acuse de recibo.",
    priority: "high",
    status: "received",
    isTest: true,
  });
  console.log("Datos de ensayo insertados y claramente identificados.");
  process.exit(0);
}

seed().catch(error => {
  console.error(error);
  process.exit(1);
});
