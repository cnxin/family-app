import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { AuthSetupStatus } from '@family/contracts';
import { useAuth } from '../lib/auth';
import { api, ApiError } from '../lib/api';
import { Button, Card, Input } from '../components/ui';
import { NavIcon } from '../components/nav-icon';
import { applyTheme, readTheme } from '../lib/theme';

export function LoginPage() {
  const { signIn } = useAuth();
  // 登录前的页面不在外壳里，自己按这台设备选过的深浅色来。
  useEffect(() => applyTheme(readTheme()), []);
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  // 服务器上还没有任何家庭：登录无从谈起，直接去首次初始化。查不到状态就照常显示登录。
  useEffect(() => {
    let active = true;
    api<AuthSetupStatus>('/auth/setup/status', { auth: false })
      .then((status) => {
        if (active && !status.initialized) navigate('/setup', { replace: true });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn({ loginName: loginName.trim(), password });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.status === 401
            ? '账号或密码不对'
            : caught.message
          : '连不上服务器',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-full place-items-center overflow-hidden px-5 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_60%_70%_at_50%_0%,var(--color-accent-soft),transparent)] opacity-75"
      />
      <Card className="relative w-full max-w-[384px] rounded-2xl p-6 sm:p-8">
        <form onSubmit={submit}>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent shadow-[0_4px_12px_oklch(0.25_0.06_158/0.25),inset_0_1px_0_oklch(1_0_0/0.2)]"
            >
              <NavIcon name="brand" size={22} strokeWidth={1.85} />
            </span>
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">小管家</h1>
              <p className="mt-0.5 text-[13px] text-ink-soft">用家庭成员账号登录</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink-soft">账号</span>
              <Input
                autoFocus
                autoComplete="username"
                value={loginName}
                placeholder="输入账号"
                onChange={(e) => setLoginName(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink-soft">密码</span>
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                placeholder="输入密码"
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </div>

          {error ? (
            <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[13px] text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" disabled={busy || !loginName.trim()} className="mt-5 h-11 w-full">
            {busy ? '登录中…' : '登录'}
          </Button>
          <p className="mt-5 border-t border-border/65 pt-4 text-center text-[13px] text-ink-soft">
            收到了邀请？
            <Link to="/join" className="ml-1 font-medium text-accent hover:underline">
              用邀请码加入
            </Link>
          </p>
        </form>
      </Card>
    </div>
  );
}
