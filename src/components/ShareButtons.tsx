import React, { useState } from 'react';
import { Check, Link2, Linkedin, MessageCircle, Share2 } from 'lucide-react';
import { absoluteUrl } from '../seo/meta';

interface ShareButtonsProps {
  /** Site path of the page being shared, e.g. /jobs/airbnb-123. */
  path: string;
  /** Text that goes with the link (WhatsApp / X / native share). */
  text: string;
  /** utm_campaign value, e.g. "job" or "company". */
  campaign: string;
  className?: string;
}

/** The canonical URL plus UTM tags identifying where the share came from. */
export function shareUrl(path: string, source: string, campaign: string): string {
  const params = new URLSearchParams({ utm_source: source, utm_medium: 'share', utm_campaign: campaign });
  return `${absoluteUrl(path)}?${params.toString()}`;
}

const XLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
    <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
  </svg>
);

const iconButton =
  'inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors';

/**
 * Share links for a page: the device's share sheet on touch devices that
 * support it, otherwise LinkedIn / WhatsApp / X / copy link.
 */
export const ShareButtons: React.FC<ShareButtonsProps> = ({ path, text, campaign, className = '' }) => {
  const [copied, setCopied] = useState(false);

  const canNativeShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof window !== 'undefined' &&
    window.matchMedia?.('(pointer: coarse)').matches;

  const copyLink = async () => {
    const url = shareUrl(path, 'copy', campaign);
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      // Clipboard API blocked (permissions, unfocused page, in-app browsers):
      // fall back to a temporary selection + execCommand.
      const area = document.createElement('textarea');
      area.value = url;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      area.remove();
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (canNativeShare) {
    return (
      <button
        type="button"
        data-share-buttons
        onClick={() => {
          navigator.share({ title: text, text, url: shareUrl(path, 'native', campaign) }).catch(() => {
            // Share sheet dismissed.
          });
        }}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors ${className}`}
      >
        <Share2 className="w-3.5 h-3.5" />
        <span>Share</span>
      </button>
    );
  }

  const linkedIn = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl(path, 'linkedin', campaign))}`;
  const whatsApp = `https://wa.me/?text=${encodeURIComponent(`${text} ${shareUrl(path, 'whatsapp', campaign)}`)}`;
  const xPost = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl(path, 'x', campaign))}`;

  return (
    <div className={`flex items-center gap-1.5 ${className}`} data-share-buttons>
      <span className="text-[11px] text-slate-400 dark:text-slate-500 mr-0.5">Share</span>
      <a href={linkedIn} target="_blank" rel="noopener noreferrer" className={iconButton} aria-label="Share on LinkedIn" title="Share on LinkedIn">
        <Linkedin className="w-3.5 h-3.5" />
      </a>
      <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={iconButton} aria-label="Share on WhatsApp" title="Share on WhatsApp">
        <MessageCircle className="w-3.5 h-3.5" />
      </a>
      <a href={xPost} target="_blank" rel="noopener noreferrer" className={iconButton} aria-label="Share on X" title="Share on X">
        <XLogo className="w-3 h-3" />
      </a>
      <button type="button" onClick={copyLink} className={iconButton} aria-label={copied ? 'Link copied' : 'Copy link'} title={copied ? 'Link copied' : 'Copy link'}>
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5" />}
      </button>
      <span className="sr-only" aria-live="polite">{copied ? 'Link copied to clipboard' : ''}</span>
    </div>
  );
};
