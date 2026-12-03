import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { ReportAttachmentRow } from '../../types/database';
import { Button } from '../ui/Button';
import { formatDateTime } from '../../lib/utils';
import { Paperclip, Upload, Download, Trash2, FileText } from 'lucide-react';

interface ReportAttachmentsPanelProps {
  submissionId?: string | null;
  progressReportId?: string | null;
  canEdit: boolean;
  title?: string;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10MB

export const ReportAttachmentsPanel: React.FC<ReportAttachmentsPanelProps> = ({
  submissionId,
  progressReportId,
  canEdit,
  title = 'Supporting Documents & Evidence',
}) => {
  const { user } = useAuth();
  const [attachments, setAttachments] = useState<ReportAttachmentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetId = submissionId || progressReportId;

  const loadAttachments = useCallback(async () => {
    if (!targetId) {
      setAttachments([]);
      return;
    }
    setLoading(true);
    setError(null);
    let query = supabase
      .from('report_attachments')
      .select('*')
      .order('created_at', { ascending: false });

    if (submissionId) {
      query = query.eq('submission_id', submissionId);
    } else if (progressReportId) {
      query = query.eq('progress_report_id', progressReportId);
    }

    const { data, error: loadErr } = await query;
    if (loadErr) {
      setError(loadErr.message);
    } else {
      setAttachments((data || []) as ReportAttachmentRow[]);
    }
    setLoading(false);
  }, [targetId, submissionId, progressReportId]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !targetId) return;

    if (file.size > MAX_BYTES) {
      setError('File exceeds the 10 MB upload limit.');
      return;
    }

    setUploading(true);
    setError(null);
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${user.id}/${targetId}/${Date.now()}-${cleanName}`;

    const { error: uploadErr } = await supabase.storage
      .from('report-attachments')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadErr) {
      setError(uploadErr.message);
      setUploading(false);
      return;
    }

    const { error: regErr } = await supabase.rpc('register_report_attachment', {
      p_submission_id: submissionId || null,
      p_progress_report_id: progressReportId || null,
      p_bucket_id: 'report-attachments',
      p_storage_path: storagePath,
      p_file_name: file.name,
      p_mime_type: file.type || 'application/octet-stream',
      p_size_bytes: file.size,
    });

    if (regErr) {
      await supabase.storage.from('report-attachments').remove([storagePath]);
      setError(regErr.message);
      setUploading(false);
      return;
    }

    setUploading(false);
    await loadAttachments();
  };

  const handleDownload = async (item: ReportAttachmentRow) => {
    setError(null);
    const { data, error: urlErr } = await supabase.storage
      .from(item.bucket_id)
      .createSignedUrl(item.storage_path, 120);

    if (urlErr || !data?.signedUrl) {
      setError(urlErr?.message || 'Unable to generate download link.');
      return;
    }
    const a = document.createElement('a');
    a.href = data.signedUrl;
    a.target = '_blank';
    a.download = item.file_name;
    a.click();
  };

  const handleDelete = async (item: ReportAttachmentRow) => {
    setError(null);
    const { error: rpcErr } = await supabase.rpc('delete_report_attachment', {
      p_attachment_id: item.id,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    await supabase.storage.from(item.bucket_id).remove([item.storage_path]);
    await loadAttachments();
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-[#002B49]" />
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          <span className="text-xs text-slate-500">({attachments.length})</span>
        </div>

        {canEdit && targetId && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Uploading...' : 'Attach File (PDF/Image)'}
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
              className="hidden"
              disabled={uploading}
              onChange={(e) => void handleUpload(e)}
            />
          </label>
        )}
      </div>

      {!targetId && (
        <p className="text-xs text-slate-500 italic">
          Save a draft first to attach supporting files (PDFs, signed letters, photos).
        </p>
      )}

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading attachments...</p>
      ) : attachments.length === 0 && targetId ? (
        <p className="text-xs text-slate-500">No supporting documents attached yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {attachments.map((att) => (
            <li key={att.id} className="py-2 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 truncate">{att.file_name}</p>
                  <p className="text-slate-500">
                    {formatBytes(att.size_bytes)} &middot; Uploaded {formatDateTime(att.created_at)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownload(att)}
                >
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Download
                </Button>
                {canEdit && att.uploaded_by === user?.id && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleDelete(att)}
                    className="text-red-600 hover:bg-red-50"
                    title="Delete attachment"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
