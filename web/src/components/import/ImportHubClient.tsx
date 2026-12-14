"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { JobIntakePanel } from "@/components/import/JobIntakePanel";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import type { JobRecord } from "@/lib/types";
import type { TimezoneCode } from "@/lib/wa-templates";

export function ImportHubClient({
  jobs,
  applicantCounts = {},
  timezone = "WITA",
  questionTemplates,
  initialJobId,
  initialTab,
}: {
  jobs: Pick<
    JobRecord,
    | "id"
    | "slug"
    | "title"
    | "public_apply_code"
    | "status"
    | "criteria"
    | "screening_questions"
  >[];
  applicantCounts?: Record<string, number>;
  timezone?: TimezoneCode;
  questionTemplates?: string[];
  initialJobId?: string;
  initialTab?: string;
}) {
  const [selectedJobId, setSelectedJobId] = React.useState(
    initialJobId && jobs.some((j) => j.id === initialJobId)
      ? initialJobId
      : jobs[0]?.id || ""
  );

  React.useEffect(() => {
    if (initialJobId && jobs.some((j) => j.id === initialJobId)) {
      setSelectedJobId(initialJobId);
    }
  }, [initialJobId, jobs]);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) || null;

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <Link
            href="/jobs"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Daftar Lowongan</span>
          </Link>
          <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
            Tambah Pelamar
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Bagikan Link &amp; QR Drop CV, upload file CV langsung, atau tarik
            dari ekstensi Glints &amp; JobStreet.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto shrink-0">
          <div className="w-full sm:min-w-[210px] sm:w-auto">
            <Select
              compact
              aria-label="Lowongan tujuan"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  Tujuan: {j.title}
                </option>
              ))}
            </Select>
          </div>
          {selectedJob ? (
            <Link href={`/jobs/${selectedJob.slug}`} className="w-full sm:w-auto">
              <Button variant="secondary" size="sm" className="w-full sm:w-auto">
                <span>Lihat Pelamar</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      {selectedJob ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
          <JobIntakePanel
            key={selectedJob.id}
            job={selectedJob}
            applicantCount={applicantCounts[selectedJob.id] || 0}
            timezone={timezone}
            questionTemplates={questionTemplates}
            initialTab={initialTab}
            showOpenJobCta
          />
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500">
          Buat lowongan aktif terlebih dahulu di halaman Lowongan Kerja.
        </div>
      )}
    </div>
  );
}
