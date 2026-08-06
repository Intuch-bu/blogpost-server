export function validatePostData(req, res, next) {
  const { title, image, category, category_id, description, content, status_id } = req.body;

  // title: required, must be string
  if (title === undefined || title === null) {
    return res.status(400).json({ message: 'Title is required' });
  }
  if (typeof title !== 'string') {
    return res.status(400).json({ message: 'Title must be a string' });
  }

  // image: required, must be string
  if (image === undefined || image === null) {
    return res.status(400).json({ message: 'Image is required' });
  }
  if (typeof image !== 'string') {
    return res.status(400).json({ message: 'Image must be a string' });
  }

  // category: required, must be string (or category_id if number)
  const categoryVal = category !== undefined ? category : category_id;
  if (categoryVal === undefined || categoryVal === null) {
    return res.status(400).json({ message: 'Category is required' });
  }
  if (category !== undefined && typeof category !== 'string') {
    return res.status(400).json({ message: 'Category must be a string' });
  }

  // description: required, must be string
  if (description === undefined || description === null) {
    return res.status(400).json({ message: 'Description is required' });
  }
  if (typeof description !== 'string') {
    return res.status(400).json({ message: 'Description must be a string' });
  }

  // content: required, must be string
  if (content === undefined || content === null) {
    return res.status(400).json({ message: 'Content is required' });
  }
  if (typeof content !== 'string') {
    return res.status(400).json({ message: 'Content must be a string' });
  }

  // status_id: required, must be number
  if (status_id === undefined || status_id === null) {
    return res.status(400).json({ message: 'Status is required' });
  }
  if (typeof status_id !== 'number') {
    return res.status(400).json({ message: 'Status must be a number' });
  }

  next();
}
