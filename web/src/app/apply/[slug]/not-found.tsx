import { Clock } from "lucide-react";

export default function ApplyNotFoundPage() {
  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-3 shadow-xs">
        <div className="mx-auto h-11 w-11 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-700 flex items-center justify-center">
          <Clock className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h1 className="text-base font-bold text-zinc-900">
          Tautan Lowongan Sudah Tidak Aktif
        </h1>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Lowongan yang Anda cari sudah ditutup atau tautan sudah tidak
          berlaku lagi.
        </p>
      </div>
    </div>
  );
}
