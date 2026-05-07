import { useEffect, useRef, useState } from 'react';
import { MessageSquare, X } from 'lucide-react';

/**
 * Glean WebSDK chat sidebar.
 * Loads the Glean chat widget when the user opens it.
 * Requires VITE_GLEAN_APP_DOMAIN to be set.
 *
 * The container div is always mounted (hidden via CSS when closed) so the SDK
 * does not lose its mount point between open/close toggles.
 */
export default function GleanChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const domain = import.meta.env.VITE_GLEAN_APP_DOMAIN;

  useEffect(() => {
    if (!isOpen || !domain || initialized.current || !containerRef.current) return;

    import('@gleanwork/web-sdk').then((GleanWebSDK) => {
      if (containerRef.current) {
        try {
          GleanWebSDK.default.attach(domain as never);
          initialized.current = true;
        } catch (err) {
          console.warn('[GleanChatWidget] Failed to initialize Glean WebSDK:', err);
        }
      }
    }).catch((err) => {
      console.warn('[GleanChatWidget] Glean WebSDK not available:', err);
    });
  }, [isOpen, domain]);

  if (!domain) return null;

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 w-12 h-12 rounded-full bg-accent text-white shadow-lg hover:bg-accent-hover transition-all flex items-center justify-center cursor-pointer z-50"
        title={isOpen ? 'Close Glean Chat' : 'Open Glean Chat'}
      >
        {isOpen ? <X className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
      </button>

      <div
        className={`fixed bottom-20 right-6 w-96 h-[500px] bg-surface rounded-2xl border border-border card-shadow-hover overflow-hidden z-50 transition-all ${
          isOpen ? 'opacity-100 pointer-events-auto animate-fade-in' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="h-10 bg-surface-secondary border-b border-border flex items-center px-4">
          <span className="text-xs font-medium text-heading">Glean Assistant</span>
        </div>
        <div ref={containerRef} className="h-[calc(100%-40px)]" />
      </div>
    </>
  );
}
