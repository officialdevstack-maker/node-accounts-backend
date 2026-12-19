export type LoginRiskHistoryEntry = {
  ipAddress: string | null;
  deviceName: string | null;
};

export type LoginRiskInput = {
  emailVerified: boolean;
  ipAddress: string | null;
  deviceName: string | null;
  history: LoginRiskHistoryEntry[];
  recentFailedAttempts: number;
  sharedIpAccounts: number;
  sharedDeviceAccounts: number;
};

export type LoginRiskSignal = { code: string; label: string; weight: number };
export type LoginRisk = { score: number; flagged: boolean; signals: LoginRiskSignal[] };

const FLAG_THRESHOLD = 50;

export function scoreLoginRisk(input: LoginRiskInput): LoginRisk {
  const signals: LoginRiskSignal[] = [];
  const add = (code: string, label: string, weight: number) => {
    signals.push({ code, label, weight });
  };

  if (input.history.length === 0) {
    add('first_login', 'First sign-in on this account', 10);
  } else {
    if (input.ipAddress && !input.history.some((entry) => entry.ipAddress === input.ipAddress)) {
      add('new_ip', 'Sign-in from a new IP address', 20);
    }

    if (
      input.deviceName &&
      input.deviceName !== 'Unknown device' &&
      !input.history.some((entry) => entry.deviceName === input.deviceName)
    ) {
      add('new_device', 'Sign-in from an unrecognised device', 15);
    }
  }

  if (input.recentFailedAttempts >= 5) {
    add('failed_burst', `${input.recentFailedAttempts} failed sign-ins in 15 minutes`, 30);
  }
  if (input.sharedIpAccounts >= 2) {
    add('shared_ip', `IP shared with ${input.sharedIpAccounts} other accounts`, 30);
  }
  if (input.sharedDeviceAccounts >= 3) {
    add('shared_device', `Device shared with ${input.sharedDeviceAccounts} other accounts`, 20);
  }
  if (!input.emailVerified) {
    add('unverified_email', 'Email address has not been verified', 10);
  }

  const score = Math.min(100, signals.reduce((total, signal) => total + signal.weight, 0));
  return { score, flagged: score >= FLAG_THRESHOLD, signals };
}
