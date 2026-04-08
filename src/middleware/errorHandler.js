// -----------------------------------------------
// Global Error Handler
// Must be the LAST middleware registered in index.js.
// Express knows it's an error handler because it has
// 4 parameters: (err, req, res, next).
// Any route that calls next(error) lands here.
// -----------------------------------------------
const errorHandler = (err, req, res, next) => {
  // Log the error on the server for debugging
  console.error(`[ERROR] ${err.message}`);

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Something went wrong on our end.';

  res.status(statusCode).json({
    error: message,
    // Only show the stack trace in development — never in production
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

module.exports = errorHandler;
