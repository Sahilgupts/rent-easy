module.exports = function errorHandler(err, req, res, next) {
  console.error(err);
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : (err.status || 500);
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large. The limit is 5 MB.' : (status < 500 ? err.message : 'Something went wrong. Please try again.');
  if (req.path.startsWith('/api/')) return res.status(status).json({ error: message });
  res.status(status).send(message);
};
