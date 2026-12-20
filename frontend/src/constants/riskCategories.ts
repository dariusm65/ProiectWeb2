import type { RiskCategory } from '../api/client';

export type CanonicalRiskKey = RiskCategory;

export interface RiskCategoryConfig {
  key: CanonicalRiskKey;
  label: string;
  statsLabel: string;
  badgeLabel: string;
  color: string;
  badgeTextColor: string;
}

export const RISK_CATEGORY_CONFIG: Record<CanonicalRiskKey, RiskCategoryConfig> = {
  RsI: {
    key: 'RsI',
    label: 'RsI',
    statsLabel: 'RsI (risc maxim)',
    badgeLabel: 'RsI',
    color: '#dc2626',
    badgeTextColor: '#ffffff'
  },
  RsII: {
    key: 'RsII',
    label: 'RsII',
    statsLabel: 'RsII',
    badgeLabel: 'RsII',
    color: '#f97316',
    badgeTextColor: '#ffffff'
  },
  RsIII: {
    key: 'RsIII',
    label: 'RsIII',
    statsLabel: 'RsIII',
    badgeLabel: 'RsIII',
    color: '#eab308',
    badgeTextColor: '#18181b'
  },
  RsIV: {
    key: 'RsIV',
    label: 'RsIV',
    statsLabel: 'RsIV',
    badgeLabel: 'RsIV',
    color: '#84cc16',
    badgeTextColor: '#18181b'
  },
  urgency: {
    key: 'urgency',
    label: 'U1–U3',
    statsLabel: 'Urgență U1–U3',
    badgeLabel: 'U1–U3',
    color: '#a855f7',
    badgeTextColor: '#ffffff'
  },
  consolidated: {
    key: 'consolidated',
    label: 'Consolidate',
    statsLabel: 'Consolidate',
    badgeLabel: 'Consolidată',
    color: '#3b82f6',
    badgeTextColor: '#ffffff'
  },
  uncategorized: {
    key: 'uncategorized',
    label: 'Neîncadrate',
    statsLabel: 'Neîncadrate',
    badgeLabel: 'Neîncadrată',
    color: '#9ca3af',
    badgeTextColor: '#18181b'
  }
};

export const LEGEND_CATEGORY_KEYS: CanonicalRiskKey[] = [
  'RsI',
  'RsII',
  'RsIII',
  'RsIV',
  'urgency',
  'consolidated',
  'uncategorized'
];
