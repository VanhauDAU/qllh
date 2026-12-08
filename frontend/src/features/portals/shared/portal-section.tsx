import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import {
  getAdminOperations,
  listAuditEvents,
  listAdminTeacherReferrals,
  listOwnTeacherReferrals,
  searchTeachers,
} from "@qllh/services";
import type { PortalKey } from "../paths";
import { PortalFrame } from "./portal-frame";
import { AccountScreen } from "./account-screen";
import { WorkspaceScreen } from "./workspace-screen";
import { SupportScreen } from "./support-screen";
import {
  TeacherCreateDialog,
  TeacherRequestForm,
} from "./teacher-request-form";
import { ReferralReview } from "./referral-review";
import { DraftScreen } from "./draft-screen";
import { MaintenanceForm, SettingForm } from "./admin-control-forms";
import { AdminTeacherControls } from "./admin-teacher-controls";
import { HealthScreen } from "./health-screen";
import { StudentLookup } from "./student-lookup";

const sectionKeys = {
  admin: {
    teachers: "navTeachers",
    referrals: "navInvitations",
    accounts: "navAccounts",
    workspaces: "navWorkspaces",
    settings: "navSettings",
    storage: "navStorage",
    email: "navEmail",
    audit: "navAudit",
    support: "navSupport",
    maintenance: "navMaintenance",
    health: "navHealth",
    account: "navMyProfile",
  },
  teacher: {
    workspace: "navWorkspace",
    referrals: "navInvitations",
    "public-profile": "navPublicProfile",
    account: "navAccount",
    support: "navSupport",
  },
  student: { account: "navAccount", support: "navSupport" },
} as const;

export async function PortalSection({
  portal,
  section,
  query,
}: {
  portal: PortalKey;
  section: string;
  query?: { q?: string; status?: string };
}) {
  const key = (sectionKeys[portal] as Record<string, string>)[section];
  if (!key) notFound();
  const t = await getTranslations();
  return (
    <PortalFrame portal={portal}>
      {section === "account" ? (
        <AccountScreen />
      ) : section === "support" && portal !== "admin" ? (
        <SupportScreen />
      ) : section === "workspace" && portal === "teacher" ? (
        <WorkspaceScreen />
      ) : section === "public-profile" && portal === "teacher" ? (
        <DraftScreen />
      ) : section === "health" && portal === "admin" ? (
        <HealthScreen />
      ) : (
        <section>
          <header className="portal-page-heading">
            <h1>{t(key)}</h1>
            <p>
              {portal === "admin" && section === "teachers"
                ? t("teacherPageDescription")
                : t("dashboardIntro")}
            </p>
          </header>
          <SectionData portal={portal} section={section} query={query} />
        </section>
      )}
    </PortalFrame>
  );
}

async function SectionData({
  portal,
  section,
  query,
}: {
  portal: PortalKey;
  section: string;
  query?: { q?: string; status?: string };
}) {
  const actor = await getM01Actor(await headers());
  const t = await getTranslations();
  if (portal === "teacher") {
    if (section === "referrals") {
      const referrals = await listOwnTeacherReferrals(actor);
      return (
        <div className="portal-stack">
          <TeacherRequestForm mode="referral" />
          <section className="portal-panel">
            <h2>{t("navInvitations")}</h2>
            {referrals.length ? (
              <ul className="portal-list">
                {referrals.map((item) => (
                  <li key={item.id}>
                    <span>
                      <strong>{item.name}</strong>
                      <br />
                      {item.email}
                    </span>
                    <span>{item.status}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t("dashboardEmpty")}</p>
            )}
          </section>
        </div>
      );
    }
    return null;
  }
  if (portal !== "admin") return null;
  if (section === "teachers") {
    const teachers = await searchTeachers(actor, {
      query: query?.q,
      status: query?.status,
      take: 100,
    });
    const statusLabels: Record<string, string> = {
      PENDING_ACTIVATION: t("statusPending"),
      ACTIVE: t("statusActive"),
      LOCKED: t("statusLocked"),
      DELETION_PENDING: t("statusClosing"),
      DELETED: t("statusArchived"),
    };
    return (
      <div className="directory-layout">
        <div className="directory-toolbar">
          <div>
            <p className="portal-eyebrow">{t("teacherResults")}</p>
            <strong>
              {teachers.length} {t("navTeachers").toLocaleLowerCase()}
            </strong>
          </div>
          <TeacherCreateDialog />
        </div>
        <section className="portal-panel portal-directory">
          <form
            className="directory-filters"
            action="/admin/teachers"
            method="GET"
          >
            <label className="sr-only" htmlFor="teacher-search">
              {t("teacherSearch")}
            </label>
            <input
              id="teacher-search"
              className="input"
              name="q"
              defaultValue={query?.q ?? ""}
              placeholder={t("teacherSearch")}
            />
            <label className="sr-only" htmlFor="teacher-status">
              {t("teacherStatusColumn")}
            </label>
            <select
              id="teacher-status"
              className="input"
              name="status"
              defaultValue={query?.status ?? ""}
            >
              <option value="">{t("teacherFilterAll")}</option>
              <option value="PENDING_ACTIVATION">{t("statusPending")}</option>
              <option value="ACTIVE">{t("statusActive")}</option>
              <option value="LOCKED">{t("statusLocked")}</option>
            </select>
            <button className="button button-secondary" type="submit">
              {t("teacherFilterApply")}
            </button>
          </form>
          {teachers.length ? (
            <div className="directory-table-scroll">
              <table className="directory-table">
                <thead>
                  <tr>
                    <th scope="col">{t("teacherColumn")}</th>
                    <th scope="col">{t("teacherWorkspaceColumn")}</th>
                    <th scope="col">{t("teacherStatusColumn")}</th>
                    <th scope="col">{t("dashboardStorage")}</th>
                    <th scope="col">{t("teacherActionsColumn")}</th>
                  </tr>
                </thead>
                <tbody>
                  {teachers.map((teacher) => (
                    <tr key={teacher.id}>
                      <td>
                        <strong>{teacher.name}</strong>
                        <span className="directory-secondary">
                          {teacher.email}
                        </span>
                      </td>
                      <td>
                        <strong>{teacher.workspaces[0]?.name ?? "—"}</strong>
                        <span className="directory-secondary">
                          /{teacher.workspaces[0]?.slug}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`status-pill status-pill-${teacher.status.toLowerCase()}`}
                        >
                          {statusLabels[teacher.status] ?? teacher.status}
                        </span>
                      </td>
                      <td>
                        {(
                          Number(
                            teacher.workspaces[0]?.usage?.readyBytes ?? 0,
                          ) /
                          1024 ** 3
                        ).toFixed(2)}{" "}
                        GiB
                      </td>
                      <td>
                        <AdminTeacherControls
                          userId={teacher.id}
                          locks={teacher.accountLocks}
                          workspace={
                            teacher.workspaces[0]?.limits
                              ? {
                                  id: teacher.workspaces[0].id,
                                  storageBytes:
                                    teacher.workspaces[0].limits.storageBytes.toString(),
                                  version: teacher.workspaces[0].limits.version,
                                }
                              : undefined
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="directory-empty">{t("dashboardEmpty")}</div>
          )}
        </section>
      </div>
    );
  }
  if (
    section === "workspaces" ||
    section === "accounts" ||
    section === "storage"
  ) {
    const teachers = await searchTeachers(actor, { take: 100 });
    return (
      <div className="portal-stack">
        {section === "accounts" ? <StudentLookup /> : null}
        <section className="portal-panel">
          <h2>{t((sectionKeys.admin as Record<string, string>)[section])}</h2>
          {teachers.length ? (
            <ul className="portal-list">
              {teachers.map((teacher) => (
                <li key={teacher.id}>
                  <span>
                    <strong>
                      {section === "accounts"
                        ? teacher.name
                        : (teacher.workspaces[0]?.name ?? "—")}
                    </strong>
                    <br />
                    <span className="portal-muted">{teacher.email}</span>
                  </span>
                  <span>
                    {section === "storage"
                      ? `${(Number(teacher.workspaces[0]?.usage?.readyBytes ?? 0) / 1024 ** 3).toFixed(2)} GiB`
                      : section === "accounts"
                        ? teacher.status
                        : teacher.workspaces[0]?.status}
                  </span>
                  {section === "workspaces" ? (
                    <AdminTeacherControls
                      userId={teacher.id}
                      locks={teacher.accountLocks}
                      workspace={
                        teacher.workspaces[0]?.limits
                          ? {
                              id: teacher.workspaces[0].id,
                              storageBytes:
                                teacher.workspaces[0].limits.storageBytes.toString(),
                              version: teacher.workspaces[0].limits.version,
                            }
                          : undefined
                      }
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("dashboardEmpty")}</p>
          )}
        </section>
      </div>
    );
  }
  if (section === "audit") {
    const events = await listAuditEvents(actor, { take: 50 });
    return (
      <section className="portal-panel">
        <h2>{t("navAudit")}</h2>
        {events.length ? (
          <ul className="portal-list">
            {events.map((event) => (
              <li key={event.id}>
                <span>{event.action}</span>
                <time dateTime={event.createdAt.toISOString()}>
                  {event.createdAt.toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("dashboardEmpty")}</p>
        )}
      </section>
    );
  }
  const operations = await getAdminOperations(actor);
  if (section === "settings")
    return (
      <div className="portal-stack">
        <SettingForm
          versions={Object.fromEntries(
            operations.settings.map((item) => [item.key, item.version]),
          )}
        />
        <section className="portal-panel">
          <h2>{t("navSettings")}</h2>
          {operations.settings.length ? (
            <ul className="portal-list">
              {operations.settings.map((setting) => (
                <li key={setting.id}>
                  <span>{setting.key}</span>
                  <span>{String(setting.value)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("dashboardEmpty")}</p>
          )}
        </section>
      </div>
    );
  if (section === "maintenance")
    return (
      <div className="portal-stack">
        <MaintenanceForm
          version={operations.maintenance?.version ?? 1}
          mode={operations.maintenance?.mode ?? "OFF"}
        />
        <section className="portal-panel">
          <h2>{t("navMaintenance")}</h2>
          <p>{operations.maintenance?.mode ?? "—"}</p>
        </section>
      </div>
    );
  if (section === "email")
    return (
      <section className="portal-panel">
        <h2>{t("navEmail")}</h2>
        {operations.emailDeliveries.length ? (
          <ul className="portal-list">
            {operations.emailDeliveries.map((item) => (
              <li key={item.id}>
                <span>{item.templateKey}</span>
                <span>{item.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("dashboardEmpty")}</p>
        )}
      </section>
    );
  if (section === "support")
    return (
      <section className="portal-panel">
        <h2>{t("navSupport")}</h2>
        {operations.supportRequests.length ? (
          <ul className="portal-list">
            {operations.supportRequests.map((item) => (
              <li key={item.id}>
                <strong>{item.subject}</strong>
                <span>{item.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("dashboardEmpty")}</p>
        )}
      </section>
    );
  if (section === "referrals") {
    const referrals = await listAdminTeacherReferrals(actor);
    return (
      <section className="portal-panel">
        <h2>{t("navInvitations")}</h2>
        {referrals.length ? (
          <ul className="portal-list">
            {referrals.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <p className="portal-muted">
                    {item.email} · {item.workspaceName} · {item.status}
                  </p>
                  {item.reason ? <p>{item.reason}</p> : null}
                  {item.status === "PENDING" ? (
                    <ReferralReview id={item.id} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("dashboardEmpty")}</p>
        )}
      </section>
    );
  }
  return null;
}
