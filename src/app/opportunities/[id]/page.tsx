import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  MapPin,
  Sparkles,
  BrainCircuit,
  Building,
  Globe,
  Tag
} from 'lucide-react';
import { getAdminSupabase } from '@/lib/supabase';
import { formatDeadlineDisplay, getContributorLabel, toExternalUrl } from '@/lib/safe-fetch';
import { AIFitReportView } from '@/components/ai-fit-report';
import type { Opportunity } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function OpportunityDetail({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let o: Opportunity | undefined;
  const db = getAdminSupabase();
  if (db) {
    const { data } = await db.from('opportunities').select('*').eq('id', id).maybeSingle();
    if (data) o = data as Opportunity;
  }
  if (!o) notFound();

  let submittedByName = o.submitted_by_name || null;
  if (!submittedByName && o.submitted_by && db && /^[0-9a-f-]{36}$/i.test(o.submitted_by)) {
    const { data: profileData } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', o.submitted_by)
      .maybeSingle();
    if (profileData?.full_name) {
      submittedByName = profileData.full_name;
    }
  }

  const externalUrl = toExternalUrl(o.url);
  const contributorLabel = getContributorLabel(submittedByName, o.submitted_by, o.is_community);

  return (
    <div className="opportunity-detail-container">
      <Link className="back-link" href="/discover">
        <ArrowLeft size={15} /> Back to discover
      </Link>

      <div className="detail-layout">
        <div className="detail-main-column">
          <article className="panel detail-main">
            <div className="detail-eyebrow">
              <span className="soft-tag">{o.category}</span>
              {(o.is_community || contributorLabel) && (
                <span className="community-pill">
                  <Globe size={11} /> {contributorLabel || 'Community Sourced'}
                </span>
              )}
              <span className="source-label">{o.source || 'Curated'}</span>
            </div>

            <h1>{o.title}</h1>
            <div className="detail-org">
              <Building size={14} />
              <span>{o.organization}</span>
            </div>

            <p className="detail-description">{o.description}</p>

            <div className="detail-facts">
              <div>
                <MapPin size={17} />
                <span>
                  <small>Location</small>
                  <b>{o.location || 'Not specified'} · {o.mode || 'Flexible'}</b>
                </span>
              </div>
              <div>
                <CalendarDays size={17} />
                <span>
                  <small>Application Deadline</small>
                  <b>
                    {formatDeadlineDisplay(o.deadline, 'long', 'Check official page')}
                  </b>
                </span>
              </div>
            </div>

            <h2>Eligibility Requirements</h2>
            {o.eligibility?.length ? (
              <ul className="detail-list">
                {o.eligibility.map((x: string) => (
                  <li key={x}>
                    <CheckCircle2 size={16} />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="detail-empty-text">Eligibility has not been specified. Check the official opportunity page.</p>
            )}

            <h2>Skills and Focus Areas</h2>
            <div className="tag-row">
              {o.skills?.length ? (
                o.skills.map((s: string) => (
                  <span className="soft-tag" key={s}>
                    <Tag size={11} /> {s}
                  </span>
                ))
              ) : (
                <span className="detail-empty-text">Not specified</span>
              )}
            </div>

            <div className="detail-note">
              <Sparkles size={17} />
              <span>
                <b>AI-assisted listing</b>
                <small>
                  Details extracted from the source can be incomplete. Verify all dates, eligibility rules, and
                  benefits on the official page before applying.
                </small>
              </span>
            </div>

            <div className="detail-cta-row">
              <a
                className="button button-primary"
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit official opportunity <ArrowUpRight size={16} />
              </a>
              <a href="#ai-fit-report" className="button button-secondary">
                <BrainCircuit size={15} /> Jump to AI Fit Report
              </a>
            </div>
          </article>

          {/* AI Opportunity Fit Report Component */}
          <div id="ai-fit-report" className="fit-report-anchor-section">
            <AIFitReportView opportunity={o} />
          </div>
        </div>

        <aside className="panel detail-side">
          <div className="eyebrow">OPPORTUNITY SUMMARY</div>
          <h3>Quick Intelligence Brief</h3>
          <p>Review requirements early and make time for a strong, customized application.</p>

          <div className="summary-line">
            <span>Opportunity type</span>
            <b>{o.type || 'Program'}</b>
          </div>
          <div className="summary-line">
            <span>Work mode</span>
            <b>{o.mode || 'Flexible'}</b>
          </div>
          <div className="summary-line">
            <span>Stipend / prize</span>
            <b>{o.stipend || 'Not specified'}</b>
          </div>
          <div className="summary-line">
            <span>Source</span>
            <b>{o.source || 'Curated'}</b>
          </div>
          {(o.is_community || contributorLabel) && (
            <div className="summary-line">
              <span>Attribution</span>
              <b>{contributorLabel || 'Community Member'}</b>
            </div>
          )}

          <a
            className="button button-secondary button-full"
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open source page <ArrowUpRight size={15} />
          </a>

          <div className="detail-side-ai-box">
            <div className="ai-box-head">
              <BrainCircuit size={16} />
              <b>AI Fit Analysis</b>
            </div>
            <p>Generate a match breakdown tailored to your student profile.</p>
            <a href="#ai-fit-report" className="button button-primary button-full">
              <Sparkles size={14} /> View Fit Report
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}
