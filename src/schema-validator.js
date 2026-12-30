const fs = require('fs');
const path = require('path');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const requestSchema = JSON.parse(fs.readFileSync(path.join(__dirname, '../schemas/schema.json'), 'utf8'));
const responseSchema = JSON.parse(fs.readFileSync(path.join(__dirname, '../schemas/schema-response-1.0.0.json'), 'utf8'));

/**
 * Minimal JSON Schema Draft 2020-12 validator for the subset used in this project.
 */
function validate(obj, schema, path = '') {
  const errors = [];

  if (schema.type === 'object') {
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
      errors.push(`${path} must be an object`);
      return errors;
    }

    if (schema.required) {
      for (const req of schema.required) {
        if (!(req in obj)) {
          errors.push(`${path ? path + '.' : ''}${req} is required`);
        }
      }
    }

    if (schema.properties) {
      for (const key in obj) {
        if (schema.properties[key]) {
          errors.push(...validate(obj[key], schema.properties[key], `${path ? path + '.' : ''}${key}`));
        } else if (schema.additionalProperties === false) {
          errors.push(`${path ? path + '.' : ''}${key} is not allowed`);
        }
      }
    }
  } else if (schema.type === 'string') {
    if (typeof obj !== 'string') {
      errors.push(`${path} must be a string`);
    } else {
      if (schema.format === 'uuid' || schema.pattern) {
        const regex = schema.format === 'uuid' ? UUID_REGEX : new RegExp(schema.pattern);
        if (!regex.test(obj)) {
          errors.push(`${path} has invalid format`);
        }
      }
      if (schema.enum) {
        if (!schema.enum.includes(obj)) {
          errors.push(`${path} must be one of: ${schema.enum.join(', ')}`);
        }
      }
      if (schema.const) {
        if (obj !== schema.const) {
          errors.push(`${path} must be ${schema.const}`);
        }
      }
    }
  } else if (schema.type === 'boolean') {
    if (typeof obj !== 'boolean') {
      errors.push(`${path} must be a boolean`);
    }
  } else if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof obj !== 'number' || (schema.type === 'integer' && !Number.isInteger(obj))) {
      errors.push(`${path} must be ${schema.type}`);
    } else {
      if (schema.minimum !== undefined && obj < schema.minimum) {
        errors.push(`${path} must be >= ${schema.minimum}`);
      }
      if (schema.maximum !== undefined && obj > schema.maximum) {
        errors.push(`${path} must be <= ${schema.maximum}`);
      }
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(obj)) {
      errors.push(`${path} must be an array`);
    } else {
      if (schema.minItems !== undefined && obj.length < schema.minItems) {
        errors.push(`${path} must have >= ${schema.minItems} items`);
      }
      if (schema.maxItems !== undefined && obj.length > schema.maxItems) {
        errors.push(`${path} must have <= ${schema.maxItems} items`);
      }
      if (schema.items) {
        obj.forEach((item, i) => {
          errors.push(...validate(item, schema.items, `${path}[${i}]`));
        });
      }
    }
  }

  // Handle top-level const if type is not specified
  if (schema.const !== undefined && schema.type === undefined) {
    if (obj !== schema.const) {
      errors.push(`${path} must be ${schema.const}`);
    }
  }

  return errors;
}

function validateToolRequest(obj) {
  const errors = validate(obj, requestSchema);
  return {
    ok: errors.length === 0,
    errors
  };
}

function validateToolResponse(obj) {
  const errors = validate(obj, responseSchema);
  return {
    ok: errors.length === 0,
    errors
  };
}

module.exports = {
  validateToolRequest,
  validateToolResponse
};
