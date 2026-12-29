export const accepted = () => ({ duplicate: false });
export const duplicate = () => ({ duplicate: true });
export const error = (message: string) => ({ error: message });
