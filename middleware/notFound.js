module.exports = function notFound(req, res, next) {
  res.status(404).send('Page not found');
};
