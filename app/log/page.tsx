"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "../../firebase";

type LogAction =
  | "CLIENT_EDIT"
  | "CLIENT_ARCHIVE"
  | "CLIENT_RESTORE"
  | "PROJECT_ADD"
  | "PROJECT_DELETE"
  | "PROJECT_STATUS_CHANGE";

type LogItem = {
  id: string;
  ts: string;
  action: LogAction;
  clientId: string;
  clientName?: string;
  before: any;
  after: any;
};

function prettyAction(a: LogAction) {
  switch (a) {
    case "CLIENT_EDIT":
      return "Ügyfél módosítás";
    case "CLIENT_ARCHIVE":
      return "Ügyfél archiválás";
    case "CLIENT_RESTORE":
      return "Ügyfél visszaállítás";
    case "PROJECT_ADD":
      return "Projekt hozzáadás";
    case "PROJECT_DELETE":
      return "Projekt törlés";
    case "PROJECT_STATUS_CHANGE":
      return "Projekt státusz";
  }
}

function formatTs(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function Badge({ action }: { action: LogAction }) {
  const cls =
    action === "CLIENT_ARCHIVE" || action === "PROJECT_DELETE"
      ? "bg-red-100 text-red-800 border-red-200"
      : action === "CLIENT_RESTORE"
      ? "bg-green-100 text-green-800 border-green-200"
      : action === "PROJECT_STATUS_CHANGE"
      ? "bg-yellow-100 text-yellow-800 border-yellow-200"
      : "bg-blue-100 text-blue-800 border-blue-200";

  return (
    <span className={`text-xs px-2 py-1 rounded-lg border font-semibold ${cls}`}>
      {prettyAction(action)}
    </span>
  );
}

function Input({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-700">{label}</label>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
      />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-700">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function LogPage() {
  const [items, setItems] = useState<LogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [actionFilter, setActionFilter] = useState<"Mind" | LogAction>("Mind");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const qy = query(collection(db, "logs"), orderBy("ts", "desc"), limit(20));
      const snap = await getDocs(qy);
      const data: LogItem[] = snap.docs.map((d) => d.data() as any);
      setItems(data);
      setLoading(false);
    };

    load().catch((e) => {
      console.error("Log betöltési hiba:", e);
      setLoading(false);
    });
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (actionFilter !== "Mind" && it.action !== actionFilter) return false;
      if (!q) return true;
      return (
        (it.clientName || "").toLowerCase().includes(q) ||
        (it.clientId || "").toLowerCase().includes(q)
      );
    });
  }, [items, actionFilter, search]);

  // Visszaállítás: a log.before értéket írjuk vissza
  const restoreFromLog = async (it: LogItem) => {
    if (!it.clientId) return;

    try {
      const ref = doc(db, "clients", it.clientId);

      // Amit visszaírunk, az action-től függ:
      if (it.action === "CLIENT_EDIT") {
        // before = {name,email,phone,note}
        await updateDoc(ref, {
          name: it.before?.name ?? "",
          email: it.before?.email ?? "",
          phone: it.before?.phone ?? "",
          note: it.before?.note ?? "",
        });
      } else if (it.action === "CLIENT_ARCHIVE" || it.action === "CLIENT_RESTORE") {
        await updateDoc(ref, {
          archived: it.before?.archived ?? false,
          archivedAt: it.before?.archivedAt ?? "",
          archivedAtISO: it.before?.archivedAtISO ?? "",
        });
      } else {
        // PROJECT_ADD / PROJECT_DELETE / PROJECT_STATUS_CHANGE
        // before = teljes projects tömb
        await updateDoc(ref, {
          projects: Array.isArray(it.before) ? it.before : [],
        });
      }

      alert("Visszaállítás megtörtént ✅ (nézd meg a főoldalon)");
    } catch (e) {
      console.error("Visszaállítás hiba:", e);
      alert("Nem sikerült visszaállítani. Nézd meg a konzolt (F12).");
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-200 via-blue-100 to-blue-50 p-4 md:p-10">
      {/* HEADER */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-6">
        <div>
          <h1 className="text-3xl md:text-5xl font-extrabold text-blue-950 drop-shadow">
            PcDoki Log
          </h1>
          <div className="text-sm text-blue-900/70 font-semibold mt-1">
            Utolsó 20 módosítás + visszaállítás
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/"
            className="rounded-xl bg-white/80 hover:bg-white border border-white shadow px-4 py-2 font-semibold text-blue-900"
          >
            Vissza a főoldalra
          </Link>
        </div>
      </div>

      {/* SZŰRŐK */}
      <div className="rounded-2xl bg-white/80 backdrop-blur border border-white shadow p-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Input
            label="Kereső (ügyfélnév vagy ID)"
            value={search}
            onChange={setSearch}
            placeholder="Pl. Kiss Péter / clientId…"
          />
          <Select
            label="Művelet szűrő"
            value={actionFilter}
            onChange={(v) => setActionFilter(v as any)}
            options={[
              { value: "Mind", label: "Mind" },
              { value: "CLIENT_EDIT", label: "Ügyfél módosítás" },
              { value: "CLIENT_ARCHIVE", label: "Ügyfél archiválás" },
              { value: "CLIENT_RESTORE", label: "Ügyfél visszaállítás" },
              { value: "PROJECT_ADD", label: "Projekt hozzáadás" },
              { value: "PROJECT_DELETE", label: "Projekt törlés" },
              { value: "PROJECT_STATUS_CHANGE", label: "Projekt státusz" },
            ]}
          />
          <div className="flex items-end">
            <div className="text-xs text-gray-600">
              A visszaállítás mindig a <b>before</b> állapotot írja vissza.
            </div>
          </div>
        </div>
      </div>

      {/* LISTA */}
      <div className="rounded-2xl bg-white/85 backdrop-blur border border-white shadow p-4">
        {loading ? (
          <div className="text-gray-700 font-semibold">Betöltés…</div>
        ) : filtered.length === 0 ? (
          <div className="text-gray-700 font-semibold">Nincs találat.</div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((it) => (
              <div
                key={it.id}
                className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge action={it.action} />
                      <div className="text-xs text-gray-600">
                        {formatTs(it.ts)}
                      </div>
                    </div>

                    <div className="mt-2 font-extrabold text-gray-900 break-words">
                      {it.clientName || "(név nélkül)"}{" "}
                      <span className="text-xs font-semibold text-gray-600">
                        — {it.clientId}
                      </span>
                    </div>

                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm font-semibold text-blue-900">
                        Részletek (before / after)
                      </summary>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                        <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
                          <div className="text-xs font-semibold text-gray-600 mb-1">Before</div>
                          <pre className="text-xs overflow-auto whitespace-pre-wrap">
                            {JSON.stringify(it.before, null, 2)}
                          </pre>
                        </div>
                        <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
                          <div className="text-xs font-semibold text-gray-600 mb-1">After</div>
                          <pre className="text-xs overflow-auto whitespace-pre-wrap">
                            {JSON.stringify(it.after, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </details>
                  </div>

                  <div className="flex flex-wrap gap-2 justify-end">
                    <button
                      onClick={() => restoreFromLog(it)}
                      className="bg-green-600 hover:bg-green-700 text-white text-sm px-3 py-2 rounded-xl shadow"
                    >
                      Visszaállítás
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}