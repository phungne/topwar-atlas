declare namespace BASE {
  type TString = string | null | undefined;

  type TNumber = number | null | undefined;

  type TBoolean = boolean | null | undefined;

  type TRequiredString = NonNullable<TString>;

  type TRequiredNumber = NonNullable<TNumber>;

  type TRequiredBoolean = NonNullable<TBoolean>;

  type TNullableString = Exclude<TString, undefined>;

  type TNullableNumber = Exclude<TNumber, undefined>;

  type TOptionalString = Exclude<TString, null>;

  type TObject = Record<string, unknown> | null | undefined;

  type TRequiredObject = NonNullable<TObject>;

  type TStringArray = string[] | null | undefined;

  type TNumberArray = number[] | null | undefined;

  type TBooleanArray = boolean[] | null | undefined;

  type TObjectArray = TRequiredObject[] | null | undefined;
}
