/** service => { permission suffix => description }. "<service>.*" is added automatically. */
export const CATALOG: Record<string, Record<string, string>> = {
  accounts: {
    'users.view': 'View accounts and profiles',
    'users.manage': 'Create, suspend and verify accounts',
    'roles.manage': 'Create roles and assign them to users',
    'security.view': 'View activity and sign-in history',
    'sessions.revoke': 'Revoke sessions and app tokens',
    'kyc.review': 'Approve or reject KYC submissions',
    'oidc.manage': 'Register and edit OIDC clients',
    'settings.manage': 'Change identity platform settings',
    'stats.view': 'View user statistics',
  },
  admin: {
    access: 'Sign in to the admin control plane',
    'audit.view': 'View the admin audit log',
    'settings.manage': 'Change platform-wide settings',
  },
  pay: {
    view: 'View payments and merchants',
    refund: 'Issue refunds',
    payout: 'Approve and send payouts',
    'disputes.manage': 'Handle chargebacks and disputes',
    settings: 'Change processor and gateway settings',
  },
  wallet: {
    view: 'View wallets and transactions',
    credit: 'Credit wallets',
    debit: 'Debit wallets',
    freeze: 'Freeze or unfreeze wallets',
    export: 'Export ledgers and statements',
  },
  cloud: {
    view: 'View projects and resources',
    'projects.manage': 'Create, configure and delete projects',
    'logs.view': 'View project logs and metrics',
  },
  survey: {
    view: 'View surveys and submissions',
    manage: 'Create and manage surveys and payouts',
    export: 'Export responses and results',
  },
  billing: {
    view: 'View invoices and usage',
    manage: 'Manage plans and billing',
    refund: 'Refund invoices and credits',
  },
};

export interface BuiltInRole {
  label: string;
  description: string;
  isSystem: boolean;
  isDefault: boolean;
  permissions: string[] | '*';
}

export const ROLES: Record<string, BuiltInRole> = {
  superadmin: { label: 'Super Admin', description: 'Unrestricted access to everything', isSystem: true, isDefault: false, permissions: '*' },
  admin: {
    label: 'Administrator',
    description: 'Manage the platform day to day',
    isSystem: true,
    isDefault: false,
    permissions: [
      'admin.access', 'admin.audit.view',
      'accounts.users.view', 'accounts.users.manage', 'accounts.security.view', 'accounts.sessions.revoke',
      'accounts.kyc.review', 'accounts.oidc.manage', 'accounts.settings.manage', 'accounts.stats.view',
      'pay.view', 'pay.refund', 'pay.payout', 'pay.disputes.manage',
      'wallet.view', 'wallet.credit', 'wallet.freeze',
      'cloud.view', 'survey.view', 'survey.manage', 'billing.view', 'billing.manage',
    ],
  },
  support: {
    label: 'Support',
    description: 'Help users and handle refunds',
    isSystem: true,
    isDefault: false,
    permissions: [
      'admin.access', 'accounts.users.view', 'accounts.security.view', 'accounts.stats.view',
      'pay.view', 'pay.refund', 'wallet.view', 'cloud.view', 'billing.view',
    ],
  },
  developer: {
    label: 'Developer',
    description: 'Build on the platform',
    isSystem: true,
    isDefault: false,
    permissions: ['admin.access', 'cloud.view', 'cloud.projects.manage', 'pay.view', 'wallet.view'],
  },
  merchant: { label: 'Merchant', description: 'Account with a business profile that can accept payments', isSystem: true, isDefault: false, permissions: [] },
  user: { label: 'User', description: 'Standard account, granted to everyone by default', isSystem: true, isDefault: true, permissions: [] },
};

export function allPermissions(): Array<{ name: string; service: string; description: string }> {
  return Object.entries(CATALOG).flatMap(([service, perms]) => [
    ...Object.entries(perms).map(([suffix, description]) => ({ name: `${service}.${suffix}`, service, description })),
    { name: `${service}.*`, service, description: `Full access to ${service}` },
  ]);
}
