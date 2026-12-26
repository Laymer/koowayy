import { ErrorNotifications } from './error-notifications';

describe('ErrorNotifications', () => {
  const messages = (service: ErrorNotifications) =>
    service.notifications().map(({ message }) => message);

  it('does not repeat a visible message', () => {
    const service = new ErrorNotifications();
    service.show('a');
    service.show('a');
    expect(messages(service)).toEqual(['a']);
  });

  it('keeps only the most recent messages', () => {
    const service = new ErrorNotifications();
    ['a', 'b', 'c', 'd'].forEach((message) => {
      service.show(message);
    });
    expect(messages(service)).toEqual(['b', 'c', 'd']);
  });

  it('dismisses one message, which can then appear again', () => {
    const service = new ErrorNotifications();
    service.show('a');
    service.show('b');
    service.dismiss(service.notifications()[0]?.id ?? -1);
    expect(messages(service)).toEqual(['b']);
    service.show('a');
    expect(messages(service)).toEqual(['b', 'a']);
  });
});
