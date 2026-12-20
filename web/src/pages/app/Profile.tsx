import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { isDemo } from "../../lib/supabase";
import { changePassword } from "../../lib/api";
import { formatDate } from "../../lib/format";
import {
  ACCENTS,
  COVERS,
  coverStyle,
  DEFAULT_NOTIFY,
  DEFAULT_PRIVACY,
  deleteMyAccount,
  getMySettings,
  readPrefs,
  saveProfileCard,
  savePrefs,
  saveSettings,
  signOutEverywhere,
  uploadCover,
  type Links,
  type MySettings,
  type Notify,
  type Prefs,
  type Privacy,
  type PublicProfile,
  type Visibility,
} from "../../lib/profile";
import type { Profile as Me } from "../../lib/types";
import { Icon } from "../../components/Icon";
import { LinkCode } from "../../components/LinkCode";
import { NicknameForm } from "../../components/NicknameForm";
import { TelegramConnect } from "../../components/TelegramConnect";
import { confirmDialog } from "../../components/Confirm";
import { PlayerCard } from "../../components/profile/PlayerCard";
import { CityPanel } from "../../components/profile/CityPanel";
import { listCities, type City } from "../../lib/cities";

const TABS = [
  { id: "card", label: "Профиль" },
  { id: "privacy", label: "Приватность" },
  { id: "notify", label: "Уведомления" },
  { id: "account", label: "Аккаунт" },
  { id: "look", label: "Вид" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Msg = { ok: boolean; text: string } | null;
const Note = ({ msg }: { msg: Msg }) =>
  msg ? (
    <div className={`alert ${msg.ok ? "alert--ok" : "alert--error"}`}>
      {msg.text}
    </div>
  ) : null;

export function Profile() {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get("tab"))?.id ??
    "card") as Tab;
  const [settings, setSettings] = useState<MySettings | null>(null);

  useEffect(() => {
    if (profile)
      getMySettings(profile)
        .then(setSettings)
        .catch(() =>
          setSettings({
            links: {},
            privacy: DEFAULT_PRIVACY,
            notify: DEFAULT_NOTIFY,
          }),
        );
  }, [profile]);

  if (!profile) return <div className="app-page muted">Профиль не найден.</div>;

  return (
    <div className="app-page pf">
      <header className="pf-top">
        <div>
          <h1>Настройки</h1>
          <p className="muted small">
            Как тебя видят другие игроки и как работает сайт
          </p>
        </div>
        <Link
          className="btn btn--small"
          to={`/u/${encodeURIComponent(profile.nickname)}`}
        >
          <Icon name="user" size={14} /> Мой профиль
        </Link>
      </header>
      <nav className="pf-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "is-active" : ""}
            onClick={() =>
              setParams(t.id === "card" ? {} : { tab: t.id }, { replace: true })
            }
          >
            {t.label}
          </button>
        ))}
      </nav>
      {!settings ? (
        <div className="panel pf-card muted">Загружаем…</div>
      ) : tab === "card" ? (
        <CardTab
          me={profile}
          links={settings.links}
          onSaved={(links) => setSettings({ ...settings, links })}
        />
      ) : tab === "privacy" ? (
        <PrivacyTab
          me={profile}
          value={settings.privacy}
          onSaved={(privacy) => setSettings({ ...settings, privacy })}
        />
      ) : tab === "notify" ? (
        <NotifyTab
          me={profile}
          value={settings.notify}
          onSaved={(notify) => setSettings({ ...settings, notify })}
        />
      ) : tab === "account" ? (
        <AccountTab />
      ) : (
        <LookTab />
      )}
    </div>
  );
}

// ---------------- Профиль ----------------
function CardTab({
  me,
  links: savedLinks,
  onSaved,
}: {
  me: Me;
  links: Links;
  onSaved: (l: Links) => void;
}) {
  const [cities, setCities] = useState<City[]>([]);
  const reloadCities = useCallback(async () => {
    setCities(await listCities(me));
  }, [me]);
  useEffect(() => {
    listCities(me)
      .then(setCities)
      .catch(() => undefined);
  }, [me]);
  const { refreshProfile } = useAuth();
  const [bio, setBio] = useState(me.bio ?? "");
  const [statusText, setStatusText] = useState(me.status_text ?? "");
  const [accent, setAccent] = useState<string | null>(me.accent ?? "yellow");
  const [cover, setCover] = useState<string | null>(
    me.cover ?? "preset:overworld",
  );
  const [links, setLinks] = useState<Links>(savedLinks);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const file = useRef<HTMLInputElement>(null);

  const preview: PublicProfile = useMemo(
    () => ({
      id: me.id,
      nickname: me.nickname,
      role: me.role,
      status: me.status,
      bio: bio.trim() || null,
      status_text: statusText.trim() || null,
      city: (() => {
        const c = cities.find(
          (x) => x.id === me.city_id && x.status === "approved",
        );
        return c ? { id: c.id, name: c.name, is_mayor: c.is_mine } : null;
      })(),
      cover,
      accent,
      badges: me.badges ?? [],
      created_at: me.created_at,
      joined_at: null,
      linked: Boolean(me.minecraft_uuid),
      is_me: true,
      links: Object.fromEntries(
        Object.entries(links)
          .filter(([, v]) => v?.trim())
          .map(([k, v]) => [
            k,
            k === "youtube" ? v!.trim() : v!.trim().replace(/^@/, ""),
          ]),
      ),
      stats: null,
      counts: { ads: 0, comments: 0 },
      ads: [],
    }),
    [me, bio, statusText, cities, cover, accent, links],
  );

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/"))
      return setMsg({ ok: false, text: "Нужна картинка" });
    if (f.size > 5 * 1024 * 1024)
      return setMsg({ ok: false, text: "Картинка больше 5 МБ" });
    setUploading(true);
    setMsg(null);
    try {
      setCover(await uploadCover(me, f));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const clean: Links = {};
      for (const [k, v] of Object.entries(links))
        if (v?.trim())
          clean[k as keyof Links] = v
            .trim()
            .replace(/^@/, k === "youtube" ? "@" : "");
      await saveProfileCard(me, {
        bio,
        status_text: statusText,
        accent,
        cover,
        links: clean,
      });
      await refreshProfile();
      onSaved(clean);
      setMsg({ ok: true, text: "Профиль сохранён" });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const link = (k: keyof Links) => ({
    value: links[k] ?? "",
    onChange: (e: { target: { value: string } }) =>
      setLinks({ ...links, [k]: e.target.value }),
  });
  const custom = cover && !cover.startsWith("preset:");

  return (
    <div className="pf-editor">
      <div className="pf-editor__preview">
        <span className="pf-label">Так тебя видят</span>
        <PlayerCard p={preview} preview />
      </div>
      <div className="pf-editor__side">
        <form className="panel pf-card pf-editor__form" onSubmit={submit}>
          <h2>Обложка</h2>
          <div className="cover-picker">
            {COVERS.map((c) => {
              const id = `preset:${c.id}`;
              return (
                <button
                  type="button"
                  key={c.id}
                  title={c.label}
                  aria-label={c.label}
                  className={`cover-opt pcover--${c.id}${cover === id ? " is-active" : ""}`}
                  onClick={() => setCover(id)}
                />
              );
            })}
            <button
              type="button"
              className={`cover-opt cover-opt--upload${custom ? " is-active" : ""}`}
              style={custom ? coverStyle(cover).style : undefined}
              onClick={() => file.current?.click()}
              disabled={uploading}
              title="Своя картинка"
            >
              {!custom && <Icon name="image" size={18} />}
              {uploading && <span className="cover-opt__busy">…</span>}
            </button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </div>

          <h2>Цвет профиля</h2>
          <div className="accent-picker">
            {ACCENTS.map((a) => (
              <button
                type="button"
                key={a.id}
                title={a.label}
                aria-label={a.label}
                className={`accent-opt${accent === a.id ? " is-active" : ""}`}
                style={{ background: a.color }}
                onClick={() => setAccent(a.id)}
              />
            ))}
          </div>

          <h2>О себе</h2>
          <label className="field">
            <span>Статус — одна строка под ником</span>
            <input
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              maxLength={80}
              placeholder="Например: ищу напарника в шахту"
            />
          </label>
          <label className="field">
            <span>Пара слов о себе</span>
            <textarea
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Строю средневековый город у реки, торгую зельями"
            />
          </label>

          <h2>Ссылки</h2>
          <div className="pf-two">
            <label className="field">
              <span>Discord</span>
              <input {...link("discord")} maxLength={40} placeholder="ник" />
            </label>
            <label className="field">
              <span>Telegram</span>
              <input {...link("telegram")} maxLength={40} placeholder="@ник" />
            </label>
            <label className="field">
              <span>YouTube</span>
              <input
                {...link("youtube")}
                maxLength={120}
                placeholder="@канал или ссылка"
              />
            </label>
            <label className="field">
              <span>Twitch</span>
              <input
                {...link("twitch")}
                maxLength={40}
                placeholder="ник канала"
              />
            </label>
          </div>
          <small className="muted">
            Кто видит ссылки — во вкладке «Приватность».
          </small>

          <Note msg={msg} />
          <div className="form__row">
            <button
              className="btn btn--primary btn--small"
              disabled={busy || uploading}
            >
              {busy ? "Сохраняем…" : "Сохранить"}
            </button>
          </div>
        </form>
        <CityPanel me={me} cities={cities} reload={reloadCities} />
      </div>
    </div>
  );
}

// ---------------- Приватность ----------------
const VIS: { id: Visibility; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "players", label: "Игроки" },
  { id: "nobody", label: "Никто" },
];
const PRIVACY_ROWS: { key: keyof Privacy; title: string; hint: string }[] = [
  { key: "links", title: "Ссылки", hint: "Discord, Telegram, YouTube, Twitch" },
  {
    key: "stats",
    title: "Статистика",
    hint: "Время в игре, блоки, мобы, смерти",
  },
  { key: "balance", title: "Баланс", hint: "Сколько АР на счету в банке" },
  {
    key: "dm",
    title: "Личные сообщения",
    hint: "Кто сможет написать тебе в мессенджере",
  },
];

function PrivacyTab({
  me,
  value,
  onSaved,
}: {
  me: Me;
  value: Privacy;
  onSaved: (p: Privacy) => void;
}) {
  const [msg, setMsg] = useState<Msg>(null);
  const set = async (key: keyof Privacy, v: Visibility) => {
    const next = { ...value, [key]: v };
    setMsg(null);
    try {
      await saveSettings(me, { [key]: v }, {});
      onSaved(next);
      setMsg({ ok: true, text: "Сохранено" });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  return (
    <section className="panel pf-card">
      <h2>Кто что видит</h2>
      <p className="muted small">
        «Игроки» — те, чью заявку одобрили. Администрация видит всё. Ник, скин,
        роль и «о себе» видны всем.
      </p>
      <div className="pf-rows">
        {PRIVACY_ROWS.map((r) => (
          <div key={r.key} className="pf-row">
            <div>
              <b>{r.title}</b>
              <small className="muted">{r.hint}</small>
            </div>
            <div className="seg seg--small">
              {VIS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={value[r.key] === v.id ? "is-active" : ""}
                  onClick={() => set(r.key, v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Note msg={msg} />
    </section>
  );
}

// ---------------- Уведомления ----------------
function NotifyTab({
  me,
  value,
  onSaved,
}: {
  me: Me;
  value: Notify;
  onSaved: (n: Notify) => void;
}) {
  const [msg, setMsg] = useState<Msg>(null);
  const toggle = async (key: keyof Notify) => {
    const next = { ...value, [key]: !value[key] };
    setMsg(null);
    try {
      await saveSettings(me, {}, { [key]: next[key] });
      onSaved(next);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const rows: { key: keyof Notify; title: string; hint: string }[] = [
    {
      key: "ads",
      title: "Мои объявления",
      hint: "Одобрили или отклонили объявление",
    },
    {
      key: "comments",
      title: "Комментарии",
      hint: "Кто-то ответил под моим объявлением",
    },
  ];
  return (
    <div className="pf-stack">
      <section className="panel pf-card">
        <h2>Telegram</h2>
        {isDemo ? (
          <p className="muted small">В демо-режиме Telegram не подключить.</p>
        ) : (
          <TelegramConnect />
        )}
      </section>
      <section className="panel pf-card">
        <h2>Что присылать</h2>
        <p className="muted small">
          Ответ по заявке на сервер приходит всегда.
        </p>
        <div className="pf-rows">
          {rows.map((r) => (
            <label key={r.key} className="pf-row pf-row--toggle">
              <div>
                <b>{r.title}</b>
                <small className="muted">{r.hint}</small>
              </div>
              <span className={`switch${value[r.key] ? " is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={value[r.key]}
                  onChange={() => toggle(r.key)}
                />
              </span>
            </label>
          ))}
        </div>
        <Note msg={msg} />
      </section>
    </div>
  );
}

// ---------------- Аккаунт ----------------
function AccountTab() {
  const { profile, signOut } = useAuth();
  const [msg, setMsg] = useState<Msg>(null);
  if (!profile) return null;

  const everywhere = async () => {
    const ok = await confirmDialog({
      title: "Выйти на всех устройствах?",
      text: "Придётся заново войти на телефоне, компьютере и везде, где ты заходил.",
      ok: "Выйти везде",
      icon: "logout",
    });
    if (!ok) return;
    try {
      await signOutEverywhere();
      await signOut();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Удалить аккаунт навсегда?",
      text: `Профиль ${profile.nickname}, объявления и комментарии на сайте пропадут. Вернуть их будет нельзя. Игровой прогресс на сервере останется.`,
      ok: "Удалить",
      danger: true,
      icon: "trash",
    });
    if (!ok) return;
    try {
      await deleteMyAccount();
      location.assign(import.meta.env.BASE_URL);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <div className="pf-grid">
      <section className="panel pf-card">
        <h2>Ник</h2>
        <NicknameForm />
      </section>
      <section className="panel pf-card">
        <h2>Привязка к игре</h2>
        {profile.minecraft_uuid ? (
          <div className="alert alert--ok">
            Аккаунт привязан
            {profile.linked_at ? ` ${formatDate(profile.linked_at)}` : ""}.
            Статистика и банк будут синхронизироваться с игрой.
          </div>
        ) : (
          <>
            <p className="muted small">
              Подтверди, что это твой ник: получи код и введи его в игре. После
              этого банк и статистика будут синхронизироваться с сервером.
            </p>
            <LinkCode />
          </>
        )}
      </section>
      {!isDemo && <PasswordForm />}
      <section className="panel pf-card">
        <h2>Вход</h2>
        <p className="muted small">
          Если заходил с чужого устройства — выйди везде, а потом смени пароль.
        </p>
        <div className="pf-actions">
          <button className="btn btn--small" onClick={signOut}>
            <Icon name="logout" size={14} /> Выйти
          </button>
          {!isDemo && (
            <button className="btn btn--small" onClick={everywhere}>
              <Icon name="shield" size={14} /> Выйти на всех устройствах
            </button>
          )}
        </div>
      </section>
      <section className="panel pf-card pf-danger">
        <h2>Удаление аккаунта</h2>
        <p className="muted small">
          Удалит профиль на сайте вместе с объявлениями и комментариями.
        </p>
        <Note msg={msg} />
        <div className="pf-actions">
          <button
            className="btn btn--small btn--danger"
            onClick={remove}
            disabled={isDemo}
          >
            <Icon name="trash" size={14} /> Удалить аккаунт
          </button>
        </div>
      </section>
    </div>
  );
}

// ---------------- Вид сайта ----------------
function LookTab() {
  const [p, setP] = useState<Prefs>(readPrefs);
  const set = (patch: Partial<Prefs>) => {
    const next = { ...p, ...patch };
    setP(next);
    savePrefs(next);
  };
  return (
    <section className="panel pf-card">
      <h2>Вид сайта</h2>
      <p className="muted small">Настройки хранятся в этом браузере.</p>
      <div className="pf-rows">
        <div className="pf-row">
          <div>
            <b>Размер текста</b>
            <small className="muted">
              Для чтения с телефона или большого экрана
            </small>
          </div>
          <div className="seg seg--small">
            {(
              [
                ["s", "Мелкий"],
                ["m", "Обычный"],
                ["l", "Крупный"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={p.text === id ? "is-active" : ""}
                onClick={() => set({ text: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="pf-row pf-row--toggle">
          <div>
            <b>Анимации</b>
            <small className="muted">Плавные появления, вращение скина</small>
          </div>
          <span className={`switch${p.motion ? " is-on" : ""}`}>
            <input
              type="checkbox"
              checked={p.motion}
              onChange={() => set({ motion: !p.motion })}
            />
          </span>
        </label>
        <label className="pf-row pf-row--toggle">
          <div>
            <b>Компактная лента</b>
            <small className="muted">
              Меньше отступов, больше постов на экране
            </small>
          </div>
          <span className={`switch${p.compact ? " is-on" : ""}`}>
            <input
              type="checkbox"
              checked={p.compact}
              onChange={() => set({ compact: !p.compact })}
            />
          </span>
        </label>
      </div>
    </section>
  );
}

function PasswordForm() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const valid = pw.length >= 8 && pw === pw2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    try {
      await changePassword(pw);
      setPw("");
      setPw2("");
      setMsg({ ok: true, text: "Пароль изменён" });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel pf-card" onSubmit={submit}>
      <h2>Пароль</h2>
      <label className="field">
        <span>Новый пароль</span>
        <input
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          autoComplete="new-password"
        />
        <small className="muted">Не короче 8 символов</small>
      </label>
      <label className="field">
        <span>Повтори пароль</span>
        <input
          type="password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          autoComplete="new-password"
        />
        {pw2 && pw !== pw2 && (
          <small className="field__bad">Пароли не совпадают</small>
        )}
      </label>
      {msg && (
        <div className={`alert ${msg.ok ? "alert--ok" : "alert--error"}`}>
          {msg.text}
        </div>
      )}
      <div className="form__row">
        <button
          className="btn btn--primary btn--small"
          disabled={busy || !valid}
        >
          {busy ? "Сохраняем…" : "Сменить пароль"}
        </button>
      </div>
    </form>
  );
}
