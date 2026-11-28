import { takeNewMilestone } from './milestones'

describe('takeNewMilestone', () => {
  beforeEach(() => localStorage.clear())
  it('fires once per crossed milestone', () => {
    expect(takeNewMilestone(9_999)).toBeNull()
    expect(takeNewMilestone(12_000)).toBe(10_000)
    expect(takeNewMilestone(15_000)).toBeNull()
    expect(takeNewMilestone(31_000)).toBe(30_000)
  })
  it('does not fire again after dropping and recovering', () => {
    takeNewMilestone(20_500)
    expect(takeNewMilestone(18_000)).toBeNull()
    expect(takeNewMilestone(20_100)).toBeNull()
  })
})
