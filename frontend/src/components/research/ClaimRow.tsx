import React, { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { Claim, ClaimStatus } from '../../types';
import { Trust } from '../../trust';
import { plural, Status } from '../ui';
import { ClaimDetail } from './ClaimDetail';

const CLAIM_STATUS: Record<ClaimStatus, Trust> = {
  unverified: { label: 'Not checked', tone: 'none' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  disputed: { label: 'Disputed', tone: 'warn' },
  false: { label: 'False', tone: 'bad' },
};

const stance = (c: Claim) =>
  c.epistemic_level === 'official_attribution'
    ? c.attributed_to ? `Said by ${c.attributed_to}; keep the attribution in the script` : 'Official statement; keep the attribution in the script'
    : c.epistemic_level === 'unattributed_rumor' ? 'Rumour from an unnamed or social media source; needs corroboration'
    : c.epistemic_level === 'analysis_or_opinion' ? 'Analysis or opinion; narrate as a viewpoint'
    : null;

export interface ClaimProps { claim: Claim; projectId: string; onUpdate: (c: Claim) => void; onDelete: () => void; open: boolean; onToggle: () => void; onNext?: () => void; }

export const ClaimRow: React.FC<ClaimProps> = (props) => {
  const { claim, open, onToggle } = props;
  const id = useId();
  const note = stance(claim);
  return (
    <li>
      <h2 className="text-base font-normal leading-normal">
        <button className="w-full pt-4 flex items-start justify-between gap-3 text-left hover:text-accent scroll-mt-28 lg:scroll-mt-4" aria-expanded={open} aria-controls={id} id={`fact-${claim.id}`} onClick={onToggle}>
          <span className="min-w-0 break-words">{claim.text}</span>
          <ChevronDown className={`w-5 h-5 mt-0.5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h2>
      <div className="pt-1 pb-4">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Status {...(CLAIM_STATUS[claim.status] ?? CLAIM_STATUS.unverified)} />
          <span className="meta">{claim.evidence.length === 0 ? 'No evidence' : plural(claim.evidence.length, 'evidence link')}</span>
        </div>
        {note && <p className="meta mt-1">{note}</p>}
      </div>
      <div id={id} hidden={!open} className="pb-6 empty:hidden">{open && <ClaimDetail {...props} />}</div>
    </li>
  );
};
