import { useState } from 'react';
import { FileDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import type { ToastType } from './Toast';
import {
  downloadTripSummaryCsv,
  downloadTripSummaryPdf,
  type TripExportBundle,
} from '../lib/exportTrip';

export function ExportTripModal({
  bundle,
  onClose,
  onNotify,
}: {
  bundle: TripExportBundle;
  onClose: () => void;
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const [includeAiSummary, setIncludeAiSummary] = useState(Boolean(bundle.aiSummary));
  const [exportingPdf, setExportingPdf] = useState(false);

  const effectiveBundle: TripExportBundle = includeAiSummary
    ? bundle
    : { ...bundle, aiSummary: null };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadTripSummaryPdf(effectiveBundle);
      onNotify('Trip summary PDF downloaded', 'success');
      onClose();
    } catch {
      onNotify('Could not generate PDF export', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    try {
      downloadTripSummaryCsv(effectiveBundle);
      onNotify('Trip summary CSV downloaded', 'success');
      onClose();
    } catch {
      onNotify('Could not generate CSV export', 'error');
    }
  };

  const stats = [
    { label: 'Travelers', count: bundle.participants.length || bundle.trip.participantCount },
    { label: 'Itinerary stops', count: bundle.itinerary.length },
    { label: 'Bookings', count: bundle.bookings.length },
    { label: 'Expenses', count: bundle.expenses.length },
    { label: 'Tasks', count: bundle.tasks.length },
    { label: 'Packing items', count: bundle.packing.length },
    { label: 'Polls', count: bundle.polls.length },
    { label: 'Saved docs', count: bundle.documents.length },
  ];

  return (
    <Modal title="Export trip summary" onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-white/60 leading-relaxed">
          Download a complete snapshot of <span className="text-white">{bundle.trip.name}</span> for
          offline access, printing, or sharing in a spreadsheet.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5"
            >
              <p className="text-base font-mono tabular-nums text-white">{stat.count}</p>
              <p className="text-[11px] text-white/45 truncate">{stat.label}</p>
            </div>
          ))}
        </div>

        {bundle.aiSummary && (
          <label className="flex items-center gap-3 p-3.5 rounded-xl border border-white/10 bg-white/[0.02] cursor-pointer hover:border-white/20 transition-colors">
            <input
              type="checkbox"
              checked={includeAiSummary}
              onChange={(e) => setIncludeAiSummary(e.target.checked)}
              className="w-4 h-4 accent-[#FF6321] rounded"
            />
            <div className="min-w-0">
              <p className="text-sm text-white">Include AI trip recap</p>
              <p className="text-xs text-white/45 truncate">{bundle.aiSummary.headline}</p>
            </div>
          </label>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="flex flex-col items-start gap-2 p-4 rounded-xl bg-brand text-white hover:bg-brand/90 transition-colors text-left disabled:opacity-60"
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              {exportingPdf ? 'Generating PDF...' : 'Export as PDF'}
            </div>
            <p className="text-xs text-white/80">
              Print-ready dossier with itinerary, bookings, balances, and checklists.
            </p>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportCsv}
            className="flex flex-col items-start gap-2 p-4 rounded-xl border border-white/15 bg-white/[0.03] text-white hover:bg-white/[0.07] transition-colors text-left disabled:opacity-50"
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              <FileSpreadsheet className="w-4 h-4 text-brand" />
              Export as CSV
            </div>
            <p className="text-xs text-white/55">
              Unified, formula-safe spreadsheet ready for Excel or Google Sheets.
            </p>
          </button>
        </div>
      </div>
    </Modal>
  );
}
