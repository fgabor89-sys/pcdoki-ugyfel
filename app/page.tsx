"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase"; // firebase.ts a gyökérben van -> app/page.tsx-ből ez jó

type Status = "Folyamatban" | "Kész" | "Alapanyagra vár";

type Project = {
  id?: string; // régi projekteknél hiányozhat
  description: string;
  price: string;
  status: Status;
  note: string;
  createdAt?: string; // régi projekteknél hiányozhat
};

type Client = {
  id: string;
  name: string;
  email: string;
  phone: string;
  note: string;
  createdAt: string;
  archived?: boolean;
  archivedAt?: string;
  projects: Project[];
};

type TempProject = {
  description: string;
  price: string;
  status: Status;
  note: string;
};

const EMPTY_TEMP_PROJECT: TempProject = {
  description: "",
  price: "",
  status: "Folyamatban",
  note: "",
};

function makeId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    // @ts-ignore
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function statusBadgeClass(status: Status) {
  switch (status) {
    case "Kész":
      return "bg-green-100 text-green-800 border-green-200";
    case "Folyamatban":
      return "bg-yellow-100 text-yellow-800 border-yellow-200";
    case "Alapanyagra vár":
      return "bg-gray-100 text-gray-800 border-gray-200";
  }
}

function statusIcon(status: Status) {
  switch (status) {
    case "Kész":
      return "✔";
    case "Folyamatban":
      return "⏳";
    case "Alapanyagra vár":
      return "📦";
  }
}

async function writeLog(params: {
  action:
    | "CLIENT_EDIT"
    | "CLIENT_ARCHIVE"
    | "CLIENT_RESTORE"
    | "PROJECT_ADD"
    | "PROJECT_DELETE"
    | "PROJECT_STATUS_CHANGE";
  clientId: string;
  clientName?: string;
  before: any;
  after: any;
}) {
  const id = makeId();
  await setDoc(doc(db, "logs", id), {
    id,
    ts: new Date().toISOString(),
    action: params.action,
    clientId: params.clientId,
    clientName: params.clientName || "",
    before: params.before ?? null,
    after: params.after ?? null,
  });
}

export default function Page() {
  // Új ügyfél form
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newNote, setNewNote] = useState("");

  // Adatok + UI
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState<"Mind" | Status>("Mind");
  const [showArchived, setShowArchived] = useState(false);

  // Projekt inputok ügyfelenként
  const [tempProjects, setTempProjects] = useState<Record<string, TempProject>>(
    {}
  );

  // Ügyfél szerkesztés (Módosít -> edit mód)
  const [editOpen, setEditOpen] = useState<Record<string, boolean>>({});
  const [draftClient, setDraftClient] = useState<
    Record<string, Pick<Client, "name" | "email" | "phone" | "note">>
  >({});

  // Betöltés
  useEffect(() => {
    const fetchClients = async () => {
      const snap = await getDocs(collection(db, "clients"));
      const data: Client[] = snap.docs.map((d) => {
        const raw = d.data() as any;
        return {
          id: d.id,
          name: raw.name ?? "",
          email: raw.email ?? "",
          phone: raw.phone ?? "",
          note: raw.note ?? "",
          createdAt: raw.createdAt ?? "",
          archived: raw.archived ?? false,
          archivedAt: raw.archivedAt ?? "",
          projects: Array.isArray(raw.projects) ? raw.projects : [],
        };
      });
      setClients(data);
    };

    fetchClients().catch((e) => console.error("Betöltési hiba:", e));
  }, []);

  // Segéd: lokális patch
  const patchClientLocal = (clientId: string, patch: Partial<Client>) => {
    setClients((prev) =>
      prev.map((c) => (c.id === clientId ? { ...c, ...patch } : c))
    );
  };

  const getTemp = (clientId: string): TempProject =>
    tempProjects[clientId] || EMPTY_TEMP_PROJECT;

  const setTemp = (clientId: string, next: TempProject) => {
    setTempProjects((prev) => ({ ...prev, [clientId]: next }));
  };

  // Dashboard (csak aktív ügyfelek projektjei)
  const dashboardCounts = useMemo(() => {
    const counts = {
      Folyamatban: 0,
      Kész: 0,
      "Alapanyagra vár": 0,
    } as Record<Status, number>;

    for (const c of clients) {
      if ((c.archived ?? false) === true) continue;
      for (const p of c.projects || []) {
        counts[p.status] = (counts[p.status] || 0) + 1;
      }
    }
    return counts;
  }, [clients]);

  // Szűrés (archív + kereső + státusz)
  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();

    return clients
      .filter((c) =>
        showArchived ? (c.archived ?? false) : !(c.archived ?? false)
      )
      .filter((c) => {
        if (!q) return true;
        return (
          (c.name || "").toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.phone || "").includes(search.trim())
        );
      })
      .map((c) => {
        if (projectFilter === "Mind") return c;
        return {
          ...c,
          projects: (c.projects || []).filter((p) => p.status === projectFilter),
        };
      });
  }, [clients, search, showArchived, projectFilter]);

  // Ügyfél hozzáadás
  const handleAddClient = async () => {
    if (!newName.trim()) return;

    const payload = {
      name: newName.trim(),
      email: newEmail.trim(),
      phone: newPhone.trim(),
      note: newNote.trim(),
      createdAt: new Date().toLocaleString(),
      archived: false,
      archivedAt: "",
      projects: [] as Project[],
    };

    try {
      const ref = await addDoc(collection(db, "clients"), payload);
      setClients((prev) => [{ id: ref.id, ...payload }, ...prev]);

      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setNewNote("");
    } catch (e) {
      console.error("Hiba az ügyfél mentésekor:", e);
    }
  };

  // Ügyfél szerkesztés nyitás/mentés/mégse
  const openEdit = (c: Client) => {
    setEditOpen((prev) => ({ ...prev, [c.id]: true }));
    setDraftClient((prev) => ({
      ...prev,
      [c.id]: { name: c.name, email: c.email, phone: c.phone, note: c.note },
    }));
  };

  const cancelEdit = (clientId: string) => {
    setEditOpen((prev) => ({ ...prev, [clientId]: false }));
    setDraftClient((prev) => {
      const copy = { ...prev };
      delete copy[clientId];
      return copy;
    });
  };

  const saveEdit = async (clientId: string) => {
    const c = clients.find((x) => x.id === clientId);
    const draft = draftClient[clientId];
    if (!c || !draft) return;

    const before = { name: c.name, email: c.email, phone: c.phone, note: c.note };
    const after = { ...draft };

    patchClientLocal(clientId, after);

    try {
      await updateDoc(doc(db, "clients", clientId), after);
      await writeLog({
        action: "CLIENT_EDIT",
        clientId,
        clientName: after.name,
        before,
        after,
      });
      cancelEdit(clientId);
    } catch (e) {
      console.error("Hiba az ügyfél frissítésekor:", e);
    }
  };

  // Archiválás / visszaállítás
  const archiveClient = async (clientId: string) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    const before = { archived: c.archived ?? false, archivedAt: c.archivedAt ?? "" };
    const after = { archived: true, archivedAt: new Date().toLocaleString() };

    patchClientLocal(clientId, after);

    try {
      await updateDoc(doc(db, "clients", clientId), after);
      await writeLog({
        action: "CLIENT_ARCHIVE",
        clientId,
        clientName: c.name,
        before,
        after,
      });
    } catch (e) {
      console.error("Hiba archiváláskor:", e);
    }
  };

  const restoreClient = async (clientId: string) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    const before = { archived: c.archived ?? false, archivedAt: c.archivedAt ?? "" };
    const after = { archived: false, archivedAt: "" };

    patchClientLocal(clientId, after);

    try {
      await updateDoc(doc(db, "clients", clientId), after);
      await writeLog({
        action: "CLIENT_RESTORE",
        clientId,
        clientName: c.name,
        before,
        after,
      });
    } catch (e) {
      console.error("Hiba visszaállításkor:", e);
    }
  };

  // Projekt hozzáadás
  const addProject = async (clientId: string) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    const temp = getTemp(clientId);
    if (!temp.description.trim()) return;

    const newProject: Project = {
      id: makeId(),
      description: temp.description.trim(),
      price: temp.price.trim(),
      status: temp.status,
      note: temp.note.trim(),
      createdAt: new Date().toLocaleString(),
    };

    const before = c.projects ?? [];
    const after = [...before, newProject];

    patchClientLocal(clientId, { projects: after });

    try {
      await updateDoc(doc(db, "clients", clientId), { projects: after });
      await writeLog({
        action: "PROJECT_ADD",
        clientId,
        clientName: c.name,
        before,
        after,
      });
      setTemp(clientId, { ...EMPTY_TEMP_PROJECT });
    } catch (e) {
      console.error("Hiba projekt mentésekor:", e);
    }
  };

  // Projekt törlés (id alapján)
  const deleteProject = async (clientId: string, projectId: string) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    const before = c.projects ?? [];
    const after = before.filter((p) => p.id !== projectId);

    patchClientLocal(clientId, { projects: after });

    try {
      await updateDoc(doc(db, "clients", clientId), { projects: after });
      await writeLog({
        action: "PROJECT_DELETE",
        clientId,
        clientName: c.name,
        before,
        after,
      });
    } catch (e) {
      console.error("Hiba projekt törlésekor:", e);
    }
  };

  // Projekt státusz módosítás (id alapján)
  const changeProjectStatus = async (
    clientId: string,
    projectId: string,
    status: Status
  ) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    const before = c.projects ?? [];
    const after = before.map((p) => (p.id === projectId ? { ...p, status } : p));

    patchClientLocal(clientId, { projects: after });

    try {
      await updateDoc(doc(db, "clients", clientId), { projects: after });
      await writeLog({
        action: "PROJECT_STATUS_CHANGE",
        clientId,
        clientName: c.name,
        before,
        after,
      });
    } catch (e) {
      console.error("Hiba státusz mentésekor:", e);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-blue-200 to-blue-50 p-4 md:p-10">
      {/* FEJLÉC */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between mb-6">
        <h1 className="text-3xl md:text-5xl font-extrabold text-blue-900 drop-shadow-lg">
          PcDoki Ügyfél adatbázis
        </h1>

        <div className="flex gap-2 self-start md:self-auto">
          <a
            href="/log"
            className="bg-white/70 hover:bg-white text-blue-900 font-semibold px-4 py-2 rounded-xl shadow"
          >
            Log (utolsó 20)
          </a>

          <button
            onClick={() => setShowArchived((v) => !v)}
            className="bg-white/70 hover:bg-white text-blue-900 font-semibold px-4 py-2 rounded-xl shadow"
          >
            {showArchived ? "Archiváltak: BE" : "Archiváltak: KI"}
          </button>
        </div>
      </div>

      {/* Dashboard */}
      <div className="mb-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-yellow-100 rounded-xl shadow-lg p-4 text-center">
          <div className="text-sm font-semibold text-yellow-700">Folyamatban</div>
          <div className="text-3xl font-bold text-yellow-800">
            {dashboardCounts["Folyamatban"]}
          </div>
        </div>
        <div className="bg-green-100 rounded-xl shadow-lg p-4 text-center">
          <div className="text-sm font-semibold text-green-700">Kész</div>
          <div className="text-3xl font-bold text-green-800">
            {dashboardCounts["Kész"]}
          </div>
        </div>
        <div className="bg-gray-100 rounded-xl shadow-lg p-4 text-center">
          <div className="text-sm font-semibold text-gray-700">Alapanyagra vár</div>
          <div className="text-3xl font-bold text-gray-800">
            {dashboardCounts["Alapanyagra vár"]}
          </div>
        </div>
      </div>

      {/* Kereső + státusz szűrő */}
      <div className="mb-5 bg-white rounded-xl shadow-lg p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex flex-col md:col-span-2">
            <label className="text-sm font-semibold text-gray-700 mb-1">Kereső</label>
            <input
              type="text"
              placeholder="Keresés név, email vagy telefon alapján…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full p-3 rounded-xl border border-gray-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 transition"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-semibold text-gray-700 mb-1">
              Projekt státusz szűrő
            </label>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value as any)}
              className="w-full p-3 rounded-xl border border-gray-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 transition"
            >
              <option value="Mind">Mind</option>
              <option value="Folyamatban">Folyamatban</option>
              <option value="Kész">Kész</option>
              <option value="Alapanyagra vár">Alapanyagra vár</option>
            </select>
          </div>
        </div>
      </div>

      {/* Új ügyfél */}
      <div className="mb-6 bg-white rounded-xl shadow-lg p-4 md:p-6">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="flex flex-col">
            <label className="text-sm font-semibold text-gray-700 mb-1">Név</label>
            <input
              type="text"
              placeholder="Pl. Kiss Péter"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 w-full"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-semibold text-gray-700 mb-1">Email</label>
            <input
              type="email"
              placeholder="pl. valaki@email.hu"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 w-full"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-semibold text-gray-700 mb-1">Telefon</label>
            <input
              type="text"
              placeholder="pl. 06 30 123 4567"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 w-full"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-sm font-semibold text-gray-700 mb-1">Megjegyzés</label>
            <input
              type="text"
              placeholder="pl. sürgős, visszahívni…"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 w-full"
            />
          </div>

          <button
            onClick={handleAddClient}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg shadow-md"
          >
            Hozzáadás
          </button>
        </div>
      </div>

      {/* Ügyfelek */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredClients.map((c) => {
          const temp = getTemp(c.id);
          const isEdit = !!editOpen[c.id];
          const draft = draftClient[c.id];

          const activeProjects = (c.projects || []).filter((p) => p.status !== "Kész");
          const doneProjects = (c.projects || []).filter((p) => p.status === "Kész");

          return (
            <div key={c.id} className="bg-white rounded-xl shadow-lg p-4">
              {/* ✅ ITT A LÉNYEG:
                 Módosít gomb ugyanazokkal az osztályokkal, mint az Archiválás/Visszaállítás */}
              <div className="flex items-start justify-between gap-3">
                <div className="text-xs text-gray-500">
                  Ügyfél rögzítve: <span className="font-semibold">{c.createdAt || "-"}</span>
                  {(c.archived ?? false) && (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-lg bg-red-100 text-red-700 border border-red-200">
                      Archivált
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  {/* Módosít – méret/stílus: text-sm px-3 py-1 rounded-lg shadow-md */}
                  {!(c.archived ?? false) && !isEdit && (
                    <button
                      onClick={() => openEdit(c)}
                      className="bg-yellow-400 hover:bg-yellow-500 text-white text-sm px-3 py-1 rounded-lg shadow-md"
                    >
                      Módosít
                    </button>
                  )}

                  {/* Archivál/Visszaállít – ugyanaz a méret/stílus */}
                  {(c.archived ?? false) ? (
                    <button
                      onClick={() => restoreClient(c.id)}
                      className="bg-green-500 hover:bg-green-600 text-white text-sm px-3 py-1 rounded-lg shadow-md"
                    >
                      Visszaállítás
                    </button>
                  ) : (
                    <button
                      onClick={() => archiveClient(c.id)}
                      className="bg-red-500 hover:bg-red-600 text-white text-sm px-3 py-1 rounded-lg shadow-md"
                    >
                      Archiválás
                    </button>
                  )}
                </div>
              </div>

              {/* Ügyfél adatok */}
              <div className="mt-3">
                {!isEdit && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-gray-50 border">
                      <div className="text-xs text-gray-500 font-semibold">Név</div>
                      <div className="font-semibold text-gray-900 break-words">{c.name || "-"}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border">
                      <div className="text-xs text-gray-500 font-semibold">Email</div>
                      <div className="font-semibold text-gray-900 break-words">{c.email || "-"}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border">
                      <div className="text-xs text-gray-500 font-semibold">Telefon</div>
                      <div className="font-semibold text-gray-900 break-words">{c.phone || "-"}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border">
                      <div className="text-xs text-gray-500 font-semibold">Megjegyzés</div>
                      <div className="font-semibold text-gray-900 break-words">{c.note || "-"}</div>
                    </div>
                  </div>
                )}

                {isEdit && draft && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Név</label>
                      <input
                        value={draft.name}
                        onChange={(e) =>
                          setDraftClient((prev) => ({
                            ...prev,
                            [c.id]: { ...prev[c.id], name: e.target.value },
                          }))
                        }
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Email</label>
                      <input
                        value={draft.email}
                        onChange={(e) =>
                          setDraftClient((prev) => ({
                            ...prev,
                            [c.id]: { ...prev[c.id], email: e.target.value },
                          }))
                        }
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Telefon</label>
                      <input
                        value={draft.phone}
                        onChange={(e) =>
                          setDraftClient((prev) => ({
                            ...prev,
                            [c.id]: { ...prev[c.id], phone: e.target.value },
                          }))
                        }
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Megjegyzés</label>
                      <input
                        value={draft.note}
                        onChange={(e) =>
                          setDraftClient((prev) => ({
                            ...prev,
                            [c.id]: { ...prev[c.id], note: e.target.value },
                          }))
                        }
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                      />
                    </div>

                    <div className="md:col-span-2 flex gap-2">
                      <button
                        onClick={() => saveEdit(c.id)}
                        className="flex-1 bg-green-500 hover:bg-green-600 text-white font-semibold px-4 py-2 rounded-lg shadow-md"
                      >
                        Mentés
                      </button>
                      <button
                        onClick={() => cancelEdit(c.id)}
                        className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-900 font-semibold px-4 py-2 rounded-lg shadow-md"
                      >
                        Mégse
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Aktív projektek */}
              {activeProjects.length > 0 && (
                <div className="mt-5">
                  <div className="font-semibold text-blue-800 mb-2">Aktív projektek</div>
                  <div className="flex flex-col gap-2">
                    {activeProjects.map((p, idx) => (
                      <div
                        key={p.id ?? `${p.description}-${p.createdAt ?? "noDate"}-${idx}`}
                        className="bg-blue-50 border border-blue-100 rounded-xl p-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-gray-900 break-words">{p.description}</div>
                            <div className="text-sm text-gray-700">
                              Ár: <span className="font-semibold">{p.price || "-"}</span>
                            </div>
                            <div className="text-sm text-gray-700 break-words">
                              Megjegyzés: <span className="font-semibold">{p.note || "-"}</span>
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              Projekt rögzítve: <span className="font-semibold">{p.createdAt || "-"}</span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-2">
                            <span className={`text-xs px-2 py-1 rounded-lg border ${statusBadgeClass(p.status)}`}>
                              {statusIcon(p.status)} {p.status}
                            </span>

                            {p.id ? (
                              <button
                                onClick={() => deleteProject(c.id, p.id!)}
                                className="bg-red-400 hover:bg-red-500 text-white text-sm px-3 py-1 rounded-lg shadow-sm"
                              >
                                Törlés
                              </button>
                            ) : (
                              <span className="text-xs text-gray-500">Régi projekt (id nélkül)</span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-col">
                          <label className="text-sm font-semibold text-gray-700 mb-1">Státusz</label>
                          <select
                            value={p.status}
                            onChange={(e) => p.id && changeProjectStatus(c.id, p.id, e.target.value as Status)}
                            className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                            disabled={!p.id}
                          >
                            <option value="Folyamatban">Folyamatban</option>
                            <option value="Kész">Kész</option>
                            <option value="Alapanyagra vár">Alapanyagra vár</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Kész projektek */}
              {doneProjects.length > 0 && (
                <div className="mt-5">
                  <div className="font-semibold text-green-800 mb-2">Kész projektek</div>
                  <div className="flex flex-col gap-2">
                    {doneProjects.map((p, idx) => (
                      <div
                        key={p.id ?? `${p.description}-${p.createdAt ?? "noDate"}-${idx}`}
                        className="bg-green-50 border border-green-100 rounded-xl p-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-gray-900 break-words">{p.description}</div>
                            <div className="text-sm text-gray-700">
                              Ár: <span className="font-semibold">{p.price || "-"}</span>
                            </div>
                            <div className="text-sm text-gray-700 break-words">
                              Megjegyzés: <span className="font-semibold">{p.note || "-"}</span>
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              Projekt rögzítve: <span className="font-semibold">{p.createdAt || "-"}</span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-2">
                            <span className={`text-xs px-2 py-1 rounded-lg border ${statusBadgeClass(p.status)}`}>
                              {statusIcon(p.status)} {p.status}
                            </span>

                            {p.id ? (
                              <button
                                onClick={() => deleteProject(c.id, p.id!)}
                                className="bg-red-400 hover:bg-red-500 text-white text-sm px-3 py-1 rounded-lg shadow-sm"
                              >
                                Törlés
                              </button>
                            ) : (
                              <span className="text-xs text-gray-500">Régi projekt (id nélkül)</span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-col">
                          <label className="text-sm font-semibold text-gray-700 mb-1">Státusz</label>
                          <select
                            value={p.status}
                            onChange={(e) => p.id && changeProjectStatus(c.id, p.id, e.target.value as Status)}
                            className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-300"
                            disabled={!p.id}
                          >
                            <option value="Folyamatban">Folyamatban</option>
                            <option value="Kész">Kész</option>
                            <option value="Alapanyagra vár">Alapanyagra vár</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Új projekt */}
              {!(c.archived ?? false) && (
                <div className="mt-6 border-t pt-4">
                  <div className="font-semibold text-gray-900 mb-3">Új projekt felvétele</div>

                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                    <div className="flex flex-col md:col-span-2">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Feladat / Projekt</label>
                      <input
                        value={temp.description}
                        onChange={(e) => setTemp(c.id, { ...temp, description: e.target.value })}
                        placeholder="Pl. javítás, új menüpont…"
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-green-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Ár</label>
                      <input
                        value={temp.price}
                        onChange={(e) => setTemp(c.id, { ...temp, price: e.target.value })}
                        placeholder="Pl. 25000"
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-green-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Megjegyzés</label>
                      <input
                        value={temp.note}
                        onChange={(e) => setTemp(c.id, { ...temp, note: e.target.value })}
                        placeholder="Pl. határidő…"
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-green-300"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label className="text-sm font-semibold text-gray-700 mb-1">Státusz</label>
                      <select
                        value={temp.status}
                        onChange={(e) => setTemp(c.id, { ...temp, status: e.target.value as Status })}
                        className="border p-2 rounded-lg shadow-sm focus:ring-2 focus:ring-green-300"
                      >
                        <option value="Folyamatban">Folyamatban</option>
                        <option value="Kész">Kész</option>
                        <option value="Alapanyagra vár">Alapanyagra vár</option>
                      </select>
                    </div>
                  </div>

                  <div className="mt-3">
                    <button
                      onClick={() => addProject(c.id)}
                      className="bg-green-500 hover:bg-green-600 text-white font-semibold px-4 py-2 rounded-lg shadow-md w-full md:w-auto"
                    >
                      Projekt hozzáadása
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}