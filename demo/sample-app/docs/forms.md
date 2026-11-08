# Forms

- Every input goes through `TextField.vue`, which shows an `error` message under the field.
- Validation lives in computed properties next to the form, and returns an empty string when the value is fine.
- Error messages say what to do, not what went wrong: "Please enter your name".
