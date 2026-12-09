"use client";

import { useTranslations } from "next-intl";
import type { AdmissionFormConfig } from "@qllh/domain";
import { applicationLevels } from "@qllh/domain/client";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";

export type ApplicationValues = Partial<{
  chineseName: string | null;
  birthDate: string | null;
  level: string | null;
  goals: string | null;
  experience: string | null;
  availability: string | null;
  questions: string | null;
  customAnswers: Record<string, string>;
}>;

/** Trường tùy chọn + câu hỏi riêng theo phiên bản form của lớp. */
export function ApplicationFields({
  config,
  values = {},
  includeBirthDate = true,
}: {
  config: AdmissionFormConfig;
  values?: ApplicationValues;
  includeBirthDate?: boolean;
}) {
  const t = useTranslations();
  const on = (field: keyof AdmissionFormConfig["fields"]) =>
    config.fields[field] === true;
  const long = (name: "goals" | "experience" | "questions", max = 1000) =>
    on(name) ? (
      <Field>
        <FieldLabel htmlFor={`app-${name}`}>
          {t(`m02AdmissionsField_${name}`)}
        </FieldLabel>
        <Textarea
          id={`app-${name}`}
          name={name}
          rows={3}
          maxLength={max}
          defaultValue={values[name] ?? ""}
        />
      </Field>
    ) : null;
  return (
    <>
      {on("chineseName") ? (
        <Field>
          <FieldLabel htmlFor="app-chineseName">
            {t("m02AdmissionsField_chineseName")}
          </FieldLabel>
          <Input
            id="app-chineseName"
            name="chineseName"
            maxLength={50}
            defaultValue={values.chineseName ?? ""}
          />
        </Field>
      ) : null}
      {includeBirthDate && on("birthDate") ? (
        <Field>
          <FieldLabel htmlFor="app-birthDate">
            {t("m02AdmissionsField_birthDate")}
          </FieldLabel>
          <Input
            id="app-birthDate"
            name="birthDate"
            type="date"
            defaultValue={values.birthDate ?? ""}
          />
        </Field>
      ) : null}
      {on("level") ? (
        <Field>
          <FieldLabel htmlFor="app-level">
            {t("m02AdmissionsField_level")}
          </FieldLabel>
          <NativeSelect
            id="app-level"
            name="level"
            className="w-full"
            defaultValue={values.level ?? ""}
          >
            <NativeSelectOption value="">
              {t("m02AdmissionsChoose")}
            </NativeSelectOption>
            {applicationLevels.map((level) => (
              <NativeSelectOption key={level} value={level}>
                {t(`m02AdmissionsLevel_${level}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      {long("goals")}
      {long("experience")}
      {on("availability") ? (
        <Field>
          <FieldLabel htmlFor="app-availability">
            {t("m02AdmissionsField_availability")}
          </FieldLabel>
          <Textarea
            id="app-availability"
            name="availability"
            rows={2}
            maxLength={500}
            defaultValue={values.availability ?? ""}
          />
        </Field>
      ) : null}
      {long("questions")}
      {config.customQuestions.map((question) => (
        <Field key={question.id}>
          <FieldLabel htmlFor={`app-${question.id}`}>
            {question.label}
            {question.required ? " *" : ""}
          </FieldLabel>
          <Textarea
            id={`app-${question.id}`}
            name={`custom.${question.id}`}
            rows={2}
            maxLength={1000}
            required={question.required}
            defaultValue={values.customAnswers?.[question.id] ?? ""}
          />
        </Field>
      ))}
    </>
  );
}

/** Đọc các trường trên thành payload API (chuỗi rỗng → null). */
export function readApplicationFields(
  form: FormData,
  config: AdmissionFormConfig,
) {
  const text = (key: string) => {
    const value = form.get(key);
    return value === null ? undefined : String(value).trim() || null;
  };
  const customAnswers: Record<string, string> = {};
  for (const question of config.customQuestions) {
    const value = String(form.get(`custom.${question.id}`) ?? "").trim();
    if (value) customAnswers[question.id] = value;
  }
  return {
    chineseName: text("chineseName"),
    birthDate: text("birthDate"),
    level: text("level"),
    goals: text("goals"),
    experience: text("experience"),
    availability: text("availability"),
    questions: text("questions"),
    customAnswers,
  };
}
