import { Container } from './ResponsiveGrid.tsx';

export interface FooterLink {
  label: string;
  href: string;
  onClick?: () => void;
}

export interface FooterProps {
  tagline?: string;
  locationNote?: string;
  links?: FooterLink[];
  careLinks?: FooterLink[];
  copyrightYear?: number;
}

export function Footer({
  tagline = 'A thoughtfully curated destination for women’s fashion, connecting you with independent boutiques and designers.',
  locationNote = 'Gokak, Karnataka · Multi-vendor women’s fashion marketplace',
  links = [],
  careLinks = [],
  copyrightYear = 2026,
}: FooterProps) {
  return (
    <footer className="mt-14 bg-footer pb-5 pt-12 text-[#f8eee8]">
      <Container>
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-surface font-serif text-[22px] text-wine"
              >
                M
              </span>
              <span className="flex flex-col">
                <strong className="font-display text-[20px] font-bold uppercase leading-none tracking-[0.4px] text-white">
                  My Style Closet
                </strong>
                <small className="mt-0.5 text-[9px] font-medium uppercase tracking-[2px] text-[#c7d0bc]">
                  THE ART OF DRESSING
                </small>
              </span>
            </div>
            <p className="mt-3 max-w-md text-[11px] leading-[1.9] text-footer-ink">{tagline}</p>
            <p className="mt-1.5 text-[11px] text-footer-ink/85">{locationNote}</p>
          </div>

          <div>
            <h3 className="mb-3 font-display text-[19px] font-semibold text-white">Quick Links</h3>
            {links.length > 0 ? (
              <nav aria-label="Footer" className="flex flex-col gap-1.5 text-[11px]">
                {links.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    onClick={(e) => {
                      if (link.onClick) {
                        e.preventDefault();
                        link.onClick();
                      }
                    }}
                    className="w-fit text-footer-ink underline-offset-4 hover:text-white hover:underline"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            ) : null}
          </div>

          <div>
            <h3 className="mb-3 font-display text-[19px] font-semibold text-white">
              Customer Care
            </h3>
            <nav aria-label="Customer Care" className="flex flex-col gap-1.5 text-[11px]">
              {(careLinks.length > 0 ? careLinks : links).map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={(e) => {
                    if (link.onClick) {
                      e.preventDefault();
                      link.onClick();
                    }
                  }}
                  className="w-fit text-footer-ink underline-offset-4 hover:text-white hover:underline"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>

          <div>
            <h3 className="mb-3 font-display text-[19px] font-semibold text-white">
              Be in the know
            </h3>
            <p className="text-[11px] leading-[1.9] text-footer-ink">
              Follow our style stories
              <br />
              Instagram · Pinterest · Facebook
            </p>
            <p className="mt-2 text-[11px] text-footer-ink">support@mystylecloset.in</p>
          </div>
        </div>

        <div className="mt-8 border-t border-white/15 pt-4 text-center text-[10px] text-footer-ink">
          © {copyrightYear} My Style Closet. All rights reserved.
        </div>
      </Container>
    </footer>
  );
}
