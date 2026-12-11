import { useCallback, useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../lib/api.js';
import { runSchema } from '../lib/validators.js';

/**
 * Schema-validated form state. Validates on submit and re-validates touched fields as they change.
 * Server-side field errors are mapped back onto the same inputs.
 */
export function useForm({ schema, initial, onSubmit }) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState({});

  const setValue = useCallback((name, value) => {
    setValues((prev) => {
      const next = { ...prev, [name]: value };
      if (touched[name] || errors[name]) {
        const { errors: all } = runSchema(schema, next);
        setErrors((e) => ({ ...e, [name]: all?.[name] }));
      }
      return next;
    });
  }, [schema, touched, errors]);

  const bind = (name) => ({
    name, value: values[name] ?? '', error: errors[name],
    onChange: (e) => setValue(name, e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e),
    onBlur: () => setTouched((t) => ({ ...t, [name]: true })),
  });

  const handleSubmit = async (e) => {
    e?.preventDefault();
    setFormError(null);
    const { values: parsed, errors: found } = runSchema(schema, values);
    if (found) { setErrors(found); setTouched(Object.fromEntries(Object.keys(found).map((k) => [k, true]))); return; }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(parsed, { reset: () => setValues(initial) });
    } catch (err) {
      const fields = getFieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setValue, setValues, errors, formError, submitting, bind, handleSubmit, setFormError };
}
