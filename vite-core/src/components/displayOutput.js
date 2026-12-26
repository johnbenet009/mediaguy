const DEFAULT_STATE = Object.freeze({
  revision: 0,
  outputs: Object.freeze({}),
  lastError: null,
  updatedAt: 0,
});

const toKey = (displayId) => String(displayId);

const cloneOutputs = (outputs) => {
  const next = {};
  for (const [key, value] of Object.entries(outputs || {})) {
    next[key] = { ...value };
  }
  return next;
};

export const applyDisplayOutput = (state, displayId, patch = {}, now = Date.now()) => {
  const base = state && typeof state === 'object' ? state : DEFAULT_STATE;
  const key = toKey(displayId);
  const outputs = cloneOutputs(base.outputs);
  const prev = outputs[key] && typeof outputs[key] === 'object' ? outputs[key] : {};
  outputs[key] = { ...prev, ...patch, displayId };
  return {
    ...base,
    revision: Number(base.revision || 0) + 1,
    outputs,
    updatedAt: now,
  };
};

export const removeDisplayOutput = (state, displayId, now = Date.now()) => {
  const base = state && typeof state === 'object' ? state : DEFAULT_STATE;
  const key = toKey(displayId);
  const outputs = cloneOutputs(base.outputs);
  if (!Object.prototype.hasOwnProperty.call(outputs, key)) {
    return {
      ...base,
      revision: Number(base.revision || 0) + 1,
      outputs,
      updatedAt: now,
    };
  }
  delete outputs[key];
  return {
    ...base,
    revision: Number(base.revision || 0) + 1,
    outputs,
    updatedAt: now,
  };
};
