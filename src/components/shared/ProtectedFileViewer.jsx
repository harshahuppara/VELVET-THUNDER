import { useEffect, useState } from 'react';
import { fetchProtectedFileBlobUrl } from '../../api.js';

export default function ProtectedFileViewer({
  fileUrl,
  fileName = 'Document',
  title = 'Clinical Document',
  iframeClassName = 'w-full h-64 rounded',
  imgClassName = 'max-w-full rounded',
}) {
  const [state, setState] = useState({ objectUrl: null, mimeType: '', error: '', loading: true });

  useEffect(() => {
    let active = true;
    let createdUrl = null;
    setState({ objectUrl: null, mimeType: '', error: '', loading: true });

    fetchProtectedFileBlobUrl(fileUrl)
      .then(({ objectUrl, mimeType }) => {
        if (!active) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        createdUrl = objectUrl;
        setState({ objectUrl, mimeType, error: '', loading: false });
      })
      .catch((err) => {
        if (!active) return;
        setState({ objectUrl: null, mimeType: '', error: err.message || 'Unable to load document', loading: false });
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [fileUrl]);

  if (state.loading) {
    return <div className="py-10 text-center text-xs text-slate-500">Loading authenticated document...</div>;
  }
  if (state.error || !state.objectUrl) {
    return (
      <div className="p-4 text-center text-xs font-semibold text-rose-700 bg-rose-50 rounded border border-rose-200">
        {state.error || 'Document unavailable'}
      </div>
    );
  }

  const isPdf =
    String(fileUrl || '').toLowerCase().endsWith('.pdf') ||
    String(state.mimeType || '').toLowerCase().includes('pdf');

  if (isPdf) {
    return <iframe src={state.objectUrl} title={title} className={iframeClassName} />;
  }
  return <img src={state.objectUrl} alt={fileName} className={imgClassName} />;
}
