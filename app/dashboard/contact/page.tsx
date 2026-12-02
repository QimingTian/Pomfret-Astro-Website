function ContactCard({
  name,
  role,
  email,
}: {
  name: string
  role: string
  email: string
}) {
  return (
    <div className="space-y-1">
      <p className="text-base font-semibold text-white">{name}</p>
      <p className="text-sm text-gray-700 dark:text-gray-300">{role}</p>
      <p className="whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">{email}</p>
    </div>
  )
}

export default function ContactPage() {
  return (
    <div className="space-y-8 pb-8 lg:-translate-x-3">
      <h1 className="text-2xl font-semibold text-apple-dark dark:text-white">Team</h1>
      <div className="flex flex-wrap gap-x-16 gap-y-8">
        <article className="boxed-fields w-[240px] shrink-0 space-y-3">
          <img src="/james.jpg" alt="James Tian" className="h-64 w-full rounded-lg object-cover" />
          <ContactCard name="James Tian" role="Founder of Pomfret Astro" email="qtian.28@pomfret.org" />
        </article>
        <article className="boxed-fields w-[240px] shrink-0 space-y-3">
          <img src="/E_Lake_Joshua.jpg" alt="Joshua Lake" className="h-64 w-full rounded-lg object-cover" />
          <ContactCard
            name="Joshua Lake"
            role="Director of Pomfret Olmsted Observatory"
            email="jlake@pomfret.org"
          />
        </article>
        <article className="boxed-fields w-[240px] shrink-0 space-y-3">
          <img src="/jua.jpg" alt="Jua Op ’t Einde" className="h-64 w-full rounded-lg object-cover" />
          <ContactCard
            name="Jua Op ’t Einde"
            role="Director of Cygnus Gymnasium Observatory"
            email="--"
          />
        </article>
        <article className="boxed-fields w-[240px] shrink-0 space-y-3">
          <img src="/lucas.jpg" alt="Lucas Shi" className="h-64 w-full rounded-lg object-cover" />
          <ContactCard
            name="Lucas Shi"
            role="All Sky Camera Project Lead"
            email="jshi.29@pomfret.org"
          />
        </article>
      </div>
    </div>
  )
}
