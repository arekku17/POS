const { query, validationResult } = require('express-validator');

const validateDashboardFilter = [
  query('filter')
    .optional()
    .isIn(['day', 'today', 'yesterday', 'week', 'month', 'year'])
    .withMessage('Invalid filter value. Must be one of: day, today, yesterday, week, month, year'),
];

/*
 * The home panel's overview also takes the "Personalizado" period:
 * filter=custom with from/to as YYYY-MM-DD (the shop's calendar days).
 */
const validateOverviewFilter = [
  query('filter')
    .optional()
    .isIn(['day', 'today', 'yesterday', 'week', 'month', 'year', 'custom'])
    .withMessage(
      'Invalid filter value. Must be one of: day, today, yesterday, week, month, year, custom'
    ),
  query('from')
    .if(query('filter').equals('custom'))
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Invalid from date. Use YYYY-MM-DD'),
  query('to')
    .optional({ values: 'falsy' })
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Invalid to date. Use YYYY-MM-DD'),
];

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map((err) => err.msg);
    return res.status(400).json({
      type: 'error',
      message: errorMessages.join(', '),
      data: null,
    });
  }
  next();
};

module.exports = {
  validateDashboardFilter,
  validateOverviewFilter,
  handleValidationErrors,
};
